# CareLoop Phase 0 — Baseline Audit

Date: 2026-09-06  
Scope: inspect only; no product or visual changes. Tests added as a safety net.

This audit is based on the current repository, not generic advice.

---

## 1. What currently works and where

| Journey | What works | Implementation |
|---|---|---|
| Parent onboarding | Three slides, then login. Skip/finish both go to `/(auth)/login`. | `frontend/src/app/onboarding/index.tsx`, `completeOnboarding` in `SessionContext.tsx` |
| Parent auth | Email/password sign-in and sign-up via Firebase Auth. Role becomes `admin` on `onAuthStateChanged`. | `(auth)/login.tsx`, `(auth)/signup.tsx`, `frontend/src/services/firebase.ts` |
| Profile creation | Signed-in parent creates one named profile. UID attached as `admin_uid`. | `(admin)/create-profile.tsx` → `POST /profiles`; `backend/routes/profiles.py`, `services/firebase.py` |
| Profile recovery | After login, `GET /profiles/mine` replaces a stale cached profileId. | `SessionContext.tsx` |
| Add memory (text) | Text is saved to Mem0; handover cache version is bumped. | `(admin)/memory.tsx` → `POST /profiles/{id}/remember` → `care_memory.remember_for_profile` |
| Add memory (voice) | Record → Whisper transcribe → user review/edit → save. Disabled on web. | `VoiceRecorder.tsx` → `POST .../transcribe` then `POST .../remember` |
| Document upload / OCR | Pick PDF/image, size/type checks, OCR + Groq cleanup, save to Mem0. Original file is not stored. | `(admin)/upload.tsx` → `POST .../upload` → `services/ocr.py` |
| Admin handover | Loads Groq briefing; uses Firestore cache when `handover_version == memory_version`. | `(admin)/index.tsx`, `(admin)/handover.tsx` → `GET .../handover` |
| Emergency card (admin) | Parent-authored text, 4000-char cap, preview. No LLM. | `(admin)/emergency.tsx` → `GET`/`PUT .../emergency` |
| Caregiver links | Create, list (poll 8s), share token/URL, revoke. | `(admin)/links.tsx` → `POST`/`GET`/`DELETE /profiles/{id}/links` |
| Caregiver token entry | Deep link `careloop://c/{token}` or paste on welcome. Name registers session and IP lock. | `(caregiver)/c/[token].tsx`, `welcome.tsx` → `POST /caregiver/session` |
| Caregiver dashboard | Home, handover, chat, emergency, profile/end-shift. Token required. | `(caregiver)/(tabs)/*` |
| Caregiver handover / chat / emergency | Token-auth backend routes; client caches handover and emergency for 4 hours. | `routes/caregiver.py`, `frontend/src/services/cache.ts` |
| Caregiver chat | Suggested chips + Q&A via Mem0 recall + Groq phrasing. | `(caregiver)/(tabs)/chat.tsx` → `POST /caregiver/chat` |
| End shift | Clears local cache and session, goes to login. | `(caregiver)/(tabs)/profile.tsx` |

Admin screens use `Screen` + `DrawerMenu`. Caregiver screens use `CaregiverDrawerMenu`. Theme tokens live in `frontend/src/constants/theme.ts`.

---

## 2. Route → journey map

| App route | Journey |
|---|---|
| `/` (`index.tsx`) | Session gate: loading → onboarding → admin / caregiver welcome / login |
| `/onboarding` | First-run explanation |
| `/(auth)/login` | Parent sign-in; “continue as caregiver” |
| `/(auth)/signup` | Parent account creation → create-profile |
| `/(admin)` | Parent home + handover preview |
| `/(admin)/create-profile` | Profile creation if none |
| `/(admin)/memory` | Add text/voice memory |
| `/(admin)/upload` | Medical record OCR (from profile, not home tiles) |
| `/(admin)/emergency` | Edit emergency card |
| `/(admin)/links` | Invite / revoke caregivers |
| `/(admin)/handover` | Preview caregiver briefing |
| `/(admin)/chat` | **Screen exists; no in-app navigation to it** |
| `/(admin)/profile` | Upload, handover, sign out |
| `/(caregiver)/welcome` | Manual token + name |
| `/(caregiver)/c/[token]` | Deep-link token + name |
| `/(caregiver)/(tabs)/home` | Caregiver dashboard |
| `/(caregiver)/(tabs)/handover` | Shift briefing |
| `/(caregiver)/(tabs)/chat` | Assistant |
| `/(caregiver)/(tabs)/emergency` | Emergency card (read-only) |
| `/(caregiver)/(tabs)/profile` | Token display + end shift |

`(caregiver)/(tabs)` is a **Stack**, not a tab navigator. `FloatingTabBar` is unused.

---

## 3. API routes and frontend callers

| Method | Path | Auth | Frontend caller |
|---|---|---|---|
| GET | `/health` | none | none |
| POST | `/profiles` | `X-Firebase-UID` | `create-profile.tsx` |
| GET | `/profiles/mine` | `X-Firebase-UID` | `SessionContext.tsx` |
| GET | `/profiles/{id}` | owned profile | **none** |
| POST | `/profiles/{id}/remember` | owned | `memory.tsx`, `VoiceRecorder.tsx` |
| POST | `/profiles/{id}/voice` | owned | **none** (ingest+save unused; client uses transcribe) |
| POST | `/profiles/{id}/transcribe` | owned | `VoiceRecorder.tsx` |
| POST | `/profiles/{id}/chat` | owned | `(admin)/chat.tsx` only (unreachable in nav) |
| GET | `/profiles/{id}/handover` | owned | admin home + handover |
| GET/PUT | `/profiles/{id}/emergency` | owned | `(admin)/emergency.tsx` |
| POST/GET | `/profiles/{id}/links` | owned | `(admin)/links.tsx` |
| DELETE | `/profiles/{id}/links/{link_id}` | owned | `(admin)/links.tsx` |
| POST | `/profiles/{id}/upload` | owned | `(admin)/upload.tsx` |
| POST | `/caregiver/session` | `X-Caregiver-Token` | welcome + `[token].tsx` |
| GET | `/caregiver/handover` | token + IP | caregiver handover |
| POST | `/caregiver/chat` | token + IP | caregiver chat |
| GET | `/caregiver/emergency` | token + IP | caregiver emergency |

---

## 4. Broken, incomplete, or risky behavior

**Broken / incomplete**

1. **Onboarding is not persisted.** `hasOnboarded` starts `false` and is never written to AsyncStorage. Every cold start hits onboarding even if Firebase Auth is still signed in (`index.tsx` + `SessionContext.tsx`).
2. **Admin assistant is orphaned.** `(admin)/chat.tsx` and `POST /profiles/{id}/chat` exist, but no drawer item, tile, or `router.push` targets `/(admin)/chat`. README claims parents can test the assistant from the dashboard.
3. **Upload history is documented, not implemented.** `upload.py` header says Firestore `uploads: [...]` (last 20). The route never writes that field.
4. **Port mismatch.** README / backend default: `8000`. `frontend/.env.example`: `8080`.
5. **No memory list/search UI.** Parents can only add facts; they cannot browse or edit stored memories.
6. **OCR → memory with no review.** Unlike voice, extracted document text is saved immediately. Phase 3 still needs a review step.
7. **No tests existed** before this phase. No Firestore security-rules file in the repo (server uses Admin SDK).

**Risky (current product still “works” this way)**

8. Admin APIs trust a **spoofable `X-Firebase-UID` header**. No Firebase ID token verification (`deps/profile_auth.py`, `api.ts`).
9. **Legacy claim:** if `admin_uid` is `None`, the first UID that hits the profile is assigned ownership.
10. **Wildcard CORS** with `allow_credentials=True` (`backend/main.py`).
11. Caregiver IP lock uses first `X-Forwarded-For` hop (`routes/caregiver.py`). Spoofable; also brittle on cellular NAT / IP change.
12. Links never expire. Raw tokens shown on parent links screen, caregiver profile, and share text.
13. Caregiver 4-hour AsyncStorage cache can show **stale emergency/handover** after parent edits until TTL or end-shift.
14. Mem0/Groq `logger.exception(... response.text)` can log provider bodies that include care content (`mem0.py`, `groq.py`, `ocr.py`).
15. `create-profile.tsx` can send `uid: ""` if `firebaseUser` is missing; backend then 401s.
16. Link generate/revoke errors are swallowed in the UI (`links.tsx`).
17. Inter fonts load from Google Fonts CDN (`_layout.tsx`) — fails offline (falls back).

---

## 5. Duplicate components, styling, hard-coded values

- `DrawerMenu.tsx` and `CaregiverDrawerMenu.tsx` are near-duplicates (animation, swipe, overlay).
- Admin chat and caregiver chat duplicate bubble/composer styles; caregiver chat does not use `Screen`.
- `frontend/src/constants/styles.ts` (`shared`) is largely unused; screens define local StyleSheets.
- `FloatingTabBar.tsx` is unused.
- Hard-coded colors outside `theme.ts`: `#F0FDF4`, `#DCFCE7`, `#FECACA`, `#7C3AED` (caregiver home, profile, upload, emergency, drawers). Theme already has `successLight`.
- Hard-coded `marginBottom: 16` in caregiver handover instead of `spacing.md`.
- Duplicate XHR upload helpers in `api.ts` (`uploadFile` vs `uploadMedicalRecord`).

---

## 6. Security and privacy

| Issue | Location | Why it matters |
|---|---|---|
| UID header, not ID token | `profile_auth.py`, `api.ts` | Knowing a UID is enough to read/write that parent's care data |
| Legacy profile claim | `require_owned_profile` | Unowned profiles can be stolen |
| CORS `*` + credentials | `main.py` | Any origin can call the API from a browser |
| IP lock via `X-Forwarded-For` | `caregiver.py` | Client can spoof lock/bypass depending on proxy setup |
| Tokens in UI and share payload | `links.tsx`, caregiver profile | Screenshots and share sheets expose the secret |
| Caregiver cache on device | `cache.ts` | Emergency card text sits in AsyncStorage for 4 hours |
| Provider error logging | mem0/groq/ocr | Possible medical text in server logs |
| No link expiry | `firebase.create_caregiver_link` | Stolen unused links stay valid until revoke |
| Medical data in Mem0 Cloud + Groq | `care_memory.py`, `ocr.py` | Third-party processing of care records; expected for this stack, must stay documented |

Admin vs caregiver split is otherwise real: caregiver routes cannot write memory, upload, or edit the emergency card.

---

## 7. Smallest safety net (this phase)

**Automated (added)**

- Backend: `pytest` against FastAPI with Firebase/Mem0/Groq mocked.
- Protects: `/health`, missing UID → 401, ownership 403, empty chat/memory validation, missing caregiver token → 401, CORS header present, `mem0_user_id` helper.

**Frontend (no new test runner)**

- `npx tsc --noEmit` in `frontend/` — first practical typecheck. Jest/Detox not added (would be product-adjacent and heavy for Phase 0).

**Manual checks (do not require UI changes)**

1. Cold start signed-out → onboarding (expected today) → login.
2. Cold start signed-in as parent → currently onboarding again (known bug); after skip, admin home or create-profile.
3. Create profile → add text memory → admin handover updates.
4. Voice on device: record, edit transcript, save; web shows unavailable.
5. Upload a small PDF; confirm success message; confirm no file stored in Firebase Storage.
6. Write emergency card → caregiver deep link → same text.
7. Generate link, open on one “device”, second IP/device rejected; revoke → caregiver 401.
8. Caregiver chat with empty memory → “not in the care profile” style answer.
9. Sign out parent; caregiver continue-as-caregiver still works without an account.

---

## 8. First practical commands

```bash
# Backend baseline (from backend/)
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest tests/ -q

# Frontend typecheck (from frontend/, after npm install)
npx --no-install tsc --noEmit
```

Checks run 2026-09-06: pytest **16 passed**. Frontend typecheck skipped (`node_modules` absent).

Live Mem0/Groq/Firebase are **not** required for `pytest`. They are required for the manual demo checklist.

---

## Deferred (later phases)

Do not fix in Phase 0: design system (P1), onboarding persistence and role nav (P2), memory workspace + OCR review (P3), reachable/trustworthy admin chat (P4), handover structure (P5), emergency UX (P6), ID-token auth / CORS / token hygiene (P7), automation states (P8), placement polish (P9).
