# Phase 0 findings

Issues from the 2026-09-06 audit. Nothing listed here has been fixed. This file does not change product behavior.

Severity: **High** = reviewer or attacker can break trust or access care data. **Medium** = demo or first-run is unreliable. **Low** = docs/code drift that does not break the main flow.

---

## 1. Onboarding flag is not persisted

| | |
|---|---|
| **Severity** | Medium |
| **Affected file or route** | `frontend/src/context/SessionContext.tsx`; gate in `frontend/src/app/index.tsx`; `completeOnboarding` in `frontend/src/app/onboarding/index.tsx` |
| **Why it matters** | `hasOnboarded` lives only in React state. A cold start always redirects to `/onboarding`, even if Firebase Auth still has a signed-in parent. The first-run flow looks unfinished and can flash the wrong screen. |
| **Suggested fix** | Persist `hasOnboarded` in AsyncStorage (same pattern as `profileId`). Restore it during session bootstrap before `index.tsx` redirects. |
| **Blocks a production-quality demo?** | **Yes, for cold start.** A signed-in parent should land on the admin home, not the slides. Does not block a demo if the app stays in memory after onboarding. |

---

## 2. Admin care assistant is unreachable

| | |
|---|---|
| **Severity** | Medium |
| **Affected file or route** | Screen `frontend/src/app/(admin)/chat.tsx`; route `/(admin)/chat`; API `POST /profiles/{profile_id}/chat`. Navigation: `frontend/src/components/ui/DrawerMenu.tsx` and `frontend/src/app/(admin)/index.tsx` have no link to it. |
| **Why it matters** | The README says parents can test the assistant from the dashboard. Caregiver chat works; parent chat does not unless the route is typed manually. Reviewers will treat the parent assistant as missing. |
| **Suggested fix** | Add a drawer item and/or home tile to `/(admin)/chat`. Do not invent a new API. |
| **Blocks a production-quality demo?** | **Partially.** Caregiver Q&A still demos. Parent-side “ask the assistant” does not. |

---

## 3. Admin APIs trust a spoofable UID header

| | |
|---|---|
| **Severity** | High |
| **Affected file or route** | `backend/deps/profile_auth.py`; `POST /profiles`, `GET /profiles/mine`, and all `/profiles/{id}/*` routes that take `X-Firebase-UID`; client `frontend/src/services/api.ts` |
| **Why it matters** | The backend never verifies a Firebase ID token. Anyone who knows or guesses an admin UID can read/write that profile’s memory, handover, emergency card, and caregiver links. `require_owned_profile` also assigns ownership when `admin_uid` is missing. |
| **Suggested fix** | Verify `Authorization: Bearer <Firebase ID token>` with Firebase Admin, then use the token’s `uid`. Keep the UID header only as a temporary local-dev fallback behind an explicit env flag, if at all. Stop auto-claiming unowned profiles. |
| **Blocks a production-quality demo?** | **Yes, for any security-conscious review.** A placement reviewer who inspects the API will not treat this as production-quality. A scripted happy-path demo can still run. |

---

## 4. Wildcard CORS

| | |
|---|---|
| **Severity** | High |
| **Affected file or route** | `backend/main.py` (`CORSMiddleware` with `allow_origins=["*"]`, `allow_credentials=True`) |
| **Why it matters** | Any browser origin can call the API. Combined with finding 3, a malicious page can act as a parent if it can supply a UID. `allow_credentials=True` with `*` is also an invalid/unsafe CORS combination. |
| **Suggested fix** | Allow only the Expo/web origins from config (localhost + LAN IP in dev; real app origin in prod). Do not use `*` with credentials. |
| **Blocks a production-quality demo?** | **Yes, for production claims.** Local Expo Go over LAN still works today; tightening CORS is required before calling the backend production-ready. |

---

## 5. Caregiver IP lock uses `X-Forwarded-For`

| | |
|---|---|
| **Severity** | High |
| **Affected file or route** | `_get_client_ip` in `backend/routes/caregiver.py`; lock in `backend/services/firebase.py` (`validate_caregiver_token`, `set_caregiver_name`); routes `POST /caregiver/session`, `GET /caregiver/handover`, `POST /caregiver/chat`, `GET /caregiver/emergency` |
| **Why it matters** | The product advertises “token bound to first device IP.” The first `X-Forwarded-For` value is client-settable unless a trusted proxy overwrites it. Shared NAT / mobile IP changes also lock out the real caregiver. The advertised control is weaker than it looks. |
| **Suggested fix** | Ignore `X-Forwarded-For` unless behind a known proxy. Prefer a server-issued session secret after first use, or bind to a hash of token + user-agent with clear “new link if the network changes” copy. Document IP lock as best-effort if you keep it. |
| **Blocks a production-quality demo?** | **Yes, if you pitch IP-lock as a security feature.** One-device happy path still demos. Do not claim it as hard device binding until this is redesigned. |

---

## 6. Upload history is documented but not stored

| | |
|---|---|
| **Severity** | Low |
| **Affected file or route** | Comment vs implementation in `backend/routes/upload.py` (`POST /profiles/{profile_id}/upload`); caller `frontend/src/app/(admin)/upload.tsx` |
| **Why it matters** | The module comment says a Firestore `uploads` list (last 20) is written so parents can see history. Only Mem0 text is saved. Parents cannot review past uploads. Comments and README-adjacent claims will fail a code walkthrough. |
| **Suggested fix** | Either append a metadata-only upload record on the profile (filename, time, char count — not the file bytes) or delete the comment and state that only extracted text is stored. |
| **Blocks a production-quality demo?** | **No.** Upload → OCR → memory still demos. History UI was never built. |

---

## 7. Backend port mismatch in setup docs

| | |
|---|---|
| **Severity** | Medium |
| **Affected file or route** | `README.md` (`uvicorn` on port **8000**); `frontend/.env.example` (`EXPO_PUBLIC_API_URL=...:8080`) |
| **Why it matters** | A new developer can point Expo at the wrong port and see network failures on every call. Looks like a broken app rather than a config typo. |
| **Suggested fix** | Make README, `.env.example`, and the uvicorn command use the same port (prefer **8000** to match `backend` docs). |
| **Blocks a production-quality demo?** | **Yes, for first-time setup.** Once `EXPO_PUBLIC_API_URL` matches the running server, the demo is unblocked. |

---

## Out of scope here

Do not fix these in this document’s workstream until you start the **security and stability baseline**. Do not start the visual design phase. Do not add unrelated features.
