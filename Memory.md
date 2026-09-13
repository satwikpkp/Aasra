# CareLoop memory

## Current verified state (2026-09-06)

- Phase 0 audit, Phase 0.5 security/stability, Phase 1 design system, Phase 2 navigation/onboarding, Phase 3 care workspace, Phase 4 AI care assistant, Phase 5 handover, Phase 6 emergency card, Phase 7 caregiver access/permissions/privacy, Phase 8 automation reliability, and **Phase 9 testing & portfolio readiness** are implemented. **No git commit has been created.**
- `npx.cmd tsc --noEmit` (frontend) — **passes**.
- Backend tests — **107 passed** (25 Phase 0.5 + 8 Phase 3 + 14 Phase 4 + 10 Phase 5 + 17 Phase 6 + 17 Phase 7 + 16 Phase 8).
- Firebase typing issue (`getReactNativePersistence` / `TS2305`) — **resolved** via `frontend/src/types/firebase-auth-rn.d.ts`.
- Remaining npm audit warnings — **not fixed** (26 vulnerabilities: 17 moderate, 9 high; deprecated `uuid@7.0.3`).
- Remaining product risks: upload history is not persisted in Firestore; legacy Mem0 excerpt formatting is unchanged; caregiver emergency cache TTL remains 4 hours; pre-Phase-7 invite records may have no `expires_at`.

## Phase 9 (2026-09-06)

User-visible / Demo artifacts:
- Created `DEMO.md` with a 5-minute placement interview script covering profile creation, grounded AI chat, handover generation, and caregiver token revocation.
- Added `backend/scripts/seed_demo.py` to populate a fictional profile without real medical data.
- Added `README.md` mermaid architecture diagram, trade-offs, and feature completion matrix.

Checks: frontend `tsc --noEmit` pass; backend 107 passed.

Deferred: npm audit vulnerabilities, historical upload persistence.

Next recommended phase: **None (Project Complete)**.

## Phase 8 (2026-09-06)

User-visible:
- (None: backend reliability improvements and documentation only).

API / auth / reliability:
- Added structured state machine documentation to `README.md` for AI chat, handover generation, voice transcription, document OCR, and memory writes.
- Validated `Idempotency-Key` length limits and concurrent in-flight deduplication waiting locks.
- Validated handover retry deduplication (Firestore caching avoids Groq double-hits).
- Validated ops logging privacy ensures no medical data or tokens are leaked to logs.

Checks: frontend `tsc --noEmit` pass; backend 107 passed.

Deferred: upload history, cache TTL, npm audit.

Next recommended phase: **Phase 9**.

## Phase 7 (2026-09-06)

User-visible:
- Parent caregiver access screen explains permissions before create, shows created/expiry/last-used/status, and confirms revoke.
- List views show a masked invite preview only. The full URL is shareable once after generate.
- Caregiver welcome and profile do not display the raw token. Caregivers get generic invalid-link errors.
- Caregiver copy states they can read handover/chat/emergency and cannot change parent records.

API / auth:
- New invites store `token_hash` (not plaintext), `expires_at` (default 168h), and session start time (default 12h session TTL).
- `GET /profiles/{id}/links` omits `token`/`url`; `POST` still returns them once. Status includes `active`, `in_use`, `expired`, `revoked`.
- Revoke sets `revoked` and clears `session_hash`. Caregiver 401s use a generic message that does not name profiles.
- Missing and not-owned admin profiles both return **404**. Caregiver headers cannot write `/profiles/...`.
- Groq/Mem0/OCR error logs no longer include provider response bodies.

Checks: frontend `tsc --noEmit` pass; backend 91 passed. Browser (Expo web `:8082`): parent generate-confirm, masked records, revoke-to-Revoked; caregiver invalid token shows generic error. Full caregiver shift with a freshly copied invite URL was not completed (clipboard read blocked).

Deferred: upload history, cache TTL, npm audit.

Next recommended phase: **Phase 8 — automation and reliable integrations**.

## Phase 6 (2026-09-06)


User-visible:
- Admin and caregiver emergency screens are read-first: name, critical conditions, allergies, medications, contacts, last verified time.
- Allergies are labeled **Allergy** (not color-only). Missing sections say “not recorded.” Incomplete or stale cards show **Not verified**.
- Admin edit is a separate mode. Replacing allergies, medications, conditions, or contacts requires confirmation. Failed saves keep the draft.
- Phone numbers and allergy/medication names are validated. Safety copy states the card is not a substitute for emergency services. No auto-dial.

API (additive; `content` is still present):
- `GET`/`PUT /profiles/{id}/emergency` and `GET /caregiver/emergency` return structured fields, `verified_at`, `verification_status`, and `missing_fields`.
- `PUT` still accepts `{ content }` for legacy clients. Structured PUT requires name, allergies, medications, and contacts. Owner Firebase auth and caregiver session checks are unchanged; caregivers have no PUT route.

Deferred (not in this phase): upload history persistence, invite-token visibility, caregiver cache TTL, npm audit, Phase 7 permission UX.

Next recommended phase: **Phase 7 — caregiver access, permissions, and privacy**.

## Phase 5 (2026-09-06)

User-visible:
- Admin and caregiver handover screens show current status, watch-outs, pending, upcoming, completed, questions, and changes since the last handover.
- Urgent watch-outs (allergies, important facts, symptoms) are visually distinct; standing medications are watch-outs, not “completed.”
- Last-generated time, refresh, and optional share (with a privacy callout) are on the full handover screens.
- Groq failure returns a structured briefing from saved facts instead of a 502.

API (additive; `summary` is still present):
- `GET /profiles/{id}/handover` and `GET /caregiver/handover` return structured sections, `generated_at`, `fallback`, `has_facts`.
- `?refresh=true` bypasses the Firestore handover cache.

Deferred (not in this phase): upload history persistence, invite-token visibility, legacy Mem0 excerpt formatting, npm audit.

Next recommended phase: **Phase 6 — emergency card and safety-critical UX**.

## Phase 4 (2026-09-06)

User-visible:
- Admin care assistant is reachable from the home quick actions and the admin drawer.
- Chat shows suggested questions derived from stored memory categories (no fabricated topics).
- Answer cards label **from care memory**, **not in care memory** (empty profile), and **general guidance — not a saved fact** (profile has facts but none matched). Source excerpts only appear for care-memory answers.
- Empty profile recall uses uncertainty copy (`no_match`) and does not call Groq.
- Unmatched questions on a profile that already has facts return `general_guidance` with empty sources, never as a stored fact.
- Loading, retry, cancel, offline/error, empty, duplicate, and over-long questions are handled in the composer.
- Safety copy: answers are not a medical diagnosis; prompts forbid diagnosis and invented medication instructions.

API (additive; `answer` is still present):
- `POST /profiles/{id}/chat` and `POST /caregiver/chat` return `grounding`, `sources`, and `why`.
- `GET /profiles/{id}/chat/suggestions` and `GET /caregiver/chat/suggestions`.
- `ChatRequest.question` max length 500.

Next recommended phase: **Phase 5 — handover and daily care operations**.

## Phase 3 (2026-09-06)

User-visible:
- Admin home and memory screen show a profile summary (identity, care status, key needs, last updated).
- Memory workspace: categories, search, recent/important sort, empty states, structured editor (source / verified by), saved-fact vs AI-handover copy.
- Upload: progress, OCR extract without auto-save, review/correct text, then save as a fact.
- Failed memory/OCR saves keep the draft.

API (additive; existing `POST /remember` still accepts `{ text }`):
- `GET /profiles/{id}/workspace`
- `GET /profiles/{id}/memories`
- `PUT /profiles/{id}/memories/{memory_id}`
- `PATCH /profiles/{id}` (rename)
- `POST /profiles/{id}/upload/extract` (OCR only)
- `POST /upload` still saves immediately (legacy)

## Phase 0.5 notes

Onboarding persistence, verified Firebase ID tokens, CORS allowlist, caregiver session secrets (not IP lock), and the 8000 port example are in place. Auth tests mock `verify_id_token` only.
