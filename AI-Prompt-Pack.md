# CareLoop AI Prompt Pack

This document is a phase-by-phase set of prompts for improving CareLoop with AI coding tools. Use one phase at a time. Do not paste all phases into one chat.

## How To Use This Pack

1. Start a fresh AI coding session for each phase.
2. Paste the `Project Context` and `Global Rules` first.
3. Paste only the prompt for the current phase.
4. Ask the AI to inspect the repository before editing anything.
5. After implementation, run the verification checklist and update `Memory.md`.
6. Commit or create a backup after every completed phase.

The AI must treat this document as implementation guidance. It must not invent requirements that are not written here or in the current phase prompt.

## Project Context

CareLoop is a privacy-conscious care coordination app for families and caregivers. It turns a person's care information into a shared, searchable memory and gives caregivers practical context during handovers and urgent situations.

Current stack:

- Frontend: Expo SDK 56, React Native, Expo Router, TypeScript
- Backend: FastAPI, Python
- Data and authentication: Firebase/Firestore
- AI memory: Mem0 Cloud
- AI generation: Groq
- Existing roles: parent/admin and caregiver
- Existing flows: onboarding, profile creation, memory, chat, handover, emergency card, caregiver invite links, token-based caregiver access, voice input, and document upload/OCR

Important existing locations:

- `frontend/src/app/`: Expo Router screens and route groups
- `frontend/src/constants/theme.ts`: current design tokens
- `backend/main.py`: FastAPI application and router registration
- `backend/routes/`: API route modules
- `backend/services/`: Firebase, AI, OCR, and care-memory integrations
- `README.md`: current setup and product context

Existing behavior must be preserved unless the current phase explicitly changes it.

## Global Rules For Every AI Session

Use these rules in every prompt:

```text
You are working on CareLoop, an existing student project that must become a polished, credible placement portfolio project.

Before changing code:
1. Inspect the relevant files and explain the current behavior briefly.
2. Identify existing patterns, dependencies, route names, API contracts, and state management.
3. Do not rewrite unrelated files or replace working integrations with mocks.
4. Do not add a library when the existing stack can solve the problem cleanly.
5. Keep TypeScript and Python type-safe. Handle loading, empty, error, offline, and permission states.
6. Never expose secrets, API keys, service-account credentials, or private medical data in logs, screenshots, test fixtures, or commits.
7. Treat AI output as assistive, not as a medical diagnosis. Use clear safety copy where relevant.
8. Use accessible labels, readable contrast, touch targets of at least 44px, and responsive layouts.
9. Keep the app usable on a small phone as well as a larger device.
10. After editing, run the narrowest relevant tests, type checks, lint checks, or build checks.
11. Report: files changed, behavior added, commands run, failures, and remaining risks.
12. Do not claim a feature works unless you verified it or clearly mark it as unverified.
```

## Phase 0: Baseline Audit And Safety Net

### Goal

Understand the current implementation before redesigning it and create a reliable baseline.

### Prompt

```text
Act as a senior engineer onboarding onto CareLoop. Do not make product or visual changes yet.

Inspect the repository, including the frontend route tree, backend routers, services, package files, environment examples, and README. Map each user journey:

- Parent/admin onboarding and profile creation
- Adding or viewing care memories
- Asking the AI care assistant a question
- Generating a caregiver handover
- Viewing and editing the emergency card
- Creating and revoking caregiver access
- Caregiver token entry and caregiver dashboard
- Voice input and document upload/OCR

Produce a concise audit containing:
1. What currently works and where it is implemented.
2. Broken, incomplete, or risky behavior.
3. API routes and their frontend callers.
4. Duplicate components, inconsistent styling, and hard-coded values.
5. Security and privacy concerns, especially wildcard CORS, authorization, token handling, logging, and medical-data exposure.
6. The smallest set of tests or manual checks needed to protect the current behavior.

Then add a lightweight baseline test plan without changing the product UI. If a test setup is missing, recommend the first practical test commands for this repository.
```

### Acceptance check

- Every major route is mapped to a user journey.
- The AI identifies real gaps from the code rather than generic advice.
- No production behavior was changed.

## Phase 1: Product Foundation And Design System

### Goal

Replace scattered visual decisions with a cohesive CareLoop visual language before redesigning screens.

### Prompt

```text
Create a CareLoop design system that feels calm, trustworthy, warm, and modern without looking like a generic healthcare template.

First inspect the existing theme, fonts, navigation, reusable components, and representative admin and caregiver screens. Then implement the foundation in small, reusable pieces:

- Color tokens for canvas, surfaces, text, muted text, primary action, success, warning, danger, and focus states
- Typography hierarchy for display, heading, body, label, caption, and numeric/emergency information
- Spacing, radius, border, elevation, icon, and motion tokens
- Reusable Button, Card, Badge, Screen, EmptyState, ErrorState, LoadingState, SectionHeader, and Field components where they fit the current architecture
- A consistent light theme with a clear route for future dark-mode support, but do not build dark mode yet

Use the existing Expo and React Native stack. Avoid introducing a UI kit unless the repository already depends on it. Keep the component API simple and typed. Migrate only two representative screens to prove the system works: the admin home and caregiver home.

Do not change backend behavior in this phase.
```

### Acceptance check

- Both home screens share the same tokens and reusable components.
- No screen contains a new random color or spacing value where a token belongs.
- Loading, error, and empty states have a consistent appearance.

## Phase 2: Navigation, Onboarding, And Role Clarity

### Goal

Make the first-time experience understandable for a parent/admin and a caregiver.

### Prompt

```text
Improve CareLoop's entry, authentication, onboarding, and role-based navigation without changing the underlying authentication provider.

Review the root redirect, login, signup, onboarding, admin route group, caregiver welcome flow, and token entry flow. Implement:

- A clear first-use explanation of what CareLoop does
- Explicit role choice with plain-language descriptions
- Predictable loading and redirect behavior while session state is resolving
- Form validation with useful inline messages
- Back navigation and recovery from interrupted onboarding
- A visible, understandable caregiver access flow that explains what a token/link grants
- Consistent headers, titles, safe-area handling, and tab navigation

Preserve route names and backend contracts unless you find a concrete bug. If you change a route, update every caller and document the migration. Test cold start, signed-out start, admin start, caregiver start, expired token, and interrupted onboarding.
```

### Acceptance check

- A new user can explain which role they selected and what happens next.
- Cold start never flashes the wrong dashboard.
- Invalid, expired, and incomplete states have recovery actions.

## Phase 3: Admin Care Profile And Memory Workspace

### Goal

Turn the core admin experience into a structured care workspace rather than a collection of basic forms.

### Prompt

```text
Redesign the parent/admin care workspace around one clear question: “What does this caregiver need to know right now?”

Inspect profile creation, profile view/edit, memory list, memory creation/editing, upload/OCR, and the existing care-memory service. Implement a polished information architecture with:

- A profile summary with identity, care status, key needs, and last updated time
- Memory categories such as medication, routine, preference, symptom, appointment, contact, and note
- Search, category filtering, sort by recent/important, and useful empty states
- A structured memory editor with validation and an explicit “source” or “verified by” field where practical
- A clear distinction between saved facts and AI-generated summaries
- Upload progress, OCR review before saving, and a way to correct extracted text
- Optimistic UI only where rollback is safe; otherwise show reliable saving states

Keep the existing Mem0 and Firestore responsibilities clear. Do not put medical decisions in the UI. Do not silently convert OCR or AI output into verified facts.
```

### Acceptance check

- A user can find an important memory in a few actions.
- Uploaded text is reviewable before it becomes part of the care memory.
- Memory failures do not lose unsaved user input.

## Phase 4: AI Care Assistant With Trustworthy Answers

### Goal

Make chat useful, transparent, and safe rather than a generic chatbot screen.

### Prompt

```text
Improve the CareLoop chat experience and its backend contract while preserving the existing Groq/Mem0 integration.

Inspect the chat screen, POST /profiles/{profile_id}/chat, care-memory retrieval, prompts, and error handling. Implement:

- Suggested questions based on available care data, without fabricating facts
- Answer cards that distinguish “from care memory” from “general guidance”
- Source memory references or a “why this answer” affordance when the backend can support it
- Clear uncertainty copy when no matching memory is found
- Conversation loading, retry, cancellation where practical, and offline/error states
- Input validation, rate-limit-friendly behavior, and protection against empty or repeated submissions
- Backend validation that the requester is authorized to access the profile
- Prompt instructions that prohibit diagnosis, invented medication instructions, and unsupported certainty

If source references require an API response change, update the Pydantic models, frontend types, and all callers together. Add tests for empty memory, conflicting memories, AI timeout, unauthorized profile access, and a normal answer.
```

### Acceptance check

- The assistant never presents an unsupported answer as a stored fact.
- Unauthorized users cannot ask questions about another profile.
- Errors explain what the user can do next.

## Phase 5: Handover And Daily Care Operations

### Goal

Make handover the strongest portfolio feature: practical, scannable, and grounded in recent care data.

### Prompt

```text
Redesign the handover experience for a caregiver changing shifts. The handover should be scannable in under one minute and useful during a busy transition.

Inspect GET /profiles/{profile_id}/handover, its generator/service, admin handover screens, caregiver handover screens, and memory timestamps. Implement:

- A summary of current status and what changed since the previous handover
- Sections for completed, pending, upcoming, watch-outs, and questions for the next caregiver
- Confidence or source indicators for generated items
- A “last generated” timestamp and refresh action
- A graceful fallback if AI generation fails, using structured recent data where possible
- Clear visual priority for urgent items without making every item look urgent
- Print/share-friendly structure only if it can be added without exposing private data unintentionally

Add a deterministic test fixture or service-level test for handover generation. Ensure the backend does not invent events, medication administration, or observations.
```

### Acceptance check

- A caregiver can identify urgent and pending items immediately.
- The handover has a reliable fallback when AI is unavailable.
- Generated content is traceable to recent care data or marked uncertain.

## Phase 6: Emergency Card And Safety-Critical UX

### Goal

Make emergency information fast to read and difficult to edit accidentally.

### Prompt

```text
Improve the emergency card across admin and caregiver roles. Treat this as safety-critical information, not a decorative profile screen.

Inspect GET and PUT /profiles/{profile_id}/emergency, the admin editor, caregiver viewer, validation, and permission checks. Implement:

- A read-first emergency view with name, critical conditions, allergies, medications, contacts, and last verified time
- Strong hierarchy and color usage that remains accessible and does not rely on color alone
- Separate edit mode with confirmation before replacing critical fields
- Required-field and format validation for phone numbers and medication/allergy entries
- A visible “not verified” state when data is incomplete or old
- Explicit authorization checks for viewing and editing
- Safe handling of missing data and failed saves

Do not create an emergency call or medical action automation unless the existing product requirements explicitly support it. Avoid wording that implies the app replaces professional emergency services.
```

### Acceptance check

- Emergency details are readable at a glance.
- Critical edits cannot be lost silently.
- The screen communicates data freshness and missing information.

## Phase 7: Caregiver Access, Permissions, And Privacy

### Goal

Make sharing controlled, understandable, and demonstrably secure for a placement review.

### Prompt

```text
Audit and improve caregiver access from invitation creation through token entry, session use, revocation, and expiry.

Inspect link creation, caregiver routes, token handling, IP/session logic, Firestore rules or server-side authorization, and all access-related UI. Implement:

- A permission explanation before access is created
- Clearly scoped access records with created time, expiry, last used time, and status
- Revocation with confirmation and immediate session invalidation where supported
- Secure token handling that avoids unnecessary persistence and never logs raw tokens
- Consistent authorization at every sensitive backend route, not only in the UI
- Safe error messages that do not reveal whether a private profile exists
- A privacy explanation suitable for a student portfolio demo

Review wildcard CORS and any development-only shortcuts. Keep local development convenient through environment configuration, but do not weaken production behavior. Add tests for valid access, expired access, revoked access, wrong profile, and unauthorized admin actions.
```

### Acceptance check

- The owner can see and revoke active caregiver access.
- Revoked or expired access fails on the backend, not merely in the UI.
- No raw token or private care content appears in logs.

## Phase 8: Automation And Reliable Integrations

### Goal

Refine the automation layer so AI, OCR, voice, and background-like operations feel dependable.

### Prompt

```text
Audit CareLoop's automation-like flows: AI chat, handover generation, voice transcription, document upload/OCR, and any asynchronous loading or refresh behavior.

For each flow, document the state machine:

- idle
- validating
- processing
- success
- partial success
- retryable failure
- permanent failure
- cancelled or expired

Then implement the most valuable missing states using the current stack. Add request timeouts, bounded retries with backoff only where safe, idempotency protection for writes, user-visible progress, and structured server logs that exclude medical content and secrets.

Do not invent a job queue or scheduler unless the repository already has one or the implementation is necessary and documented. For expensive AI work, prefer a simple reliable request flow first. Make failures recoverable and prevent duplicate memory entries after retries.
```

### Acceptance check

- Every automation-like screen has visible processing and failure states.
- A retry cannot silently duplicate a memory or handover.
- Logs are useful for debugging without containing sensitive data.

## Phase 9: Quality, Testing, And Placement Demo Readiness

### Goal

Make the project defensible in an interview: reproducible, tested, explainable, and polished.

### Prompt

```text
Prepare CareLoop for a placement portfolio review without adding superficial features.

Inspect the complete application and create a quality pass covering:

- TypeScript and Python type checking
- Lint and formatting
- API validation and authorization tests
- Frontend smoke tests for admin and caregiver journeys
- Loading, empty, error, offline, and permission states
- Accessibility labels, contrast, keyboard behavior where relevant, and touch targets
- Environment setup and reproducible README instructions
- Seed/demo data that is obviously fictional and contains no real medical information
- A short architecture diagram and trade-off explanation
- A feature inventory that marks complete, partial, and planned behavior honestly

Fix the highest-risk issues first. Do not hide failing tests or replace real behavior with screenshots. Finish with a placement-demo script that can be completed in five minutes: create profile, add memory, ask grounded question, generate handover, invite caregiver, view emergency card, revoke access.
```

### Acceptance check

- A fresh developer can run the project from the README.
- The main demo flow is repeatable in five minutes.
- Known limitations are documented instead of hidden.

## Prompt For Updating Memory.md

Use this after every phase:

```text
Update Memory.md for the CareLoop repository. Do not rewrite useful history.

Record:
- Phase completed and date
- User-visible behavior added or changed
- Files and API contracts changed
- Commands and checks run, with pass/fail results
- Known bugs, deferred decisions, and risks
- Environment variables or setup changes
- The exact next recommended phase

Keep it factual and concise. Never claim tests passed if they were not run.
```

## Reusable Review Prompt

Use this when an AI tool says the phase is complete:

```text
Review the current CareLoop changes as a skeptical senior engineer.

Look specifically for:
- Broken existing user journeys
- Authorization gaps and privacy leaks
- Incorrect frontend/backend contracts
- Race conditions, duplicate writes, and stale data
- Missing loading, empty, error, offline, and permission states
- Accessibility and mobile layout regressions
- Unsupported medical claims or fabricated AI content
- Unnecessary dependencies and over-engineering
- Tests that assert implementation details instead of behavior

Return findings first, ordered by severity, with absolute file paths and line numbers. Then list the smallest fixes needed. Do not make edits until findings are explained.
```

## Recommended Order

Use this order for the rebuild:

1. Phase 0: baseline audit
2. Phase 1: design system
3. Phase 2: onboarding and navigation
4. Phase 3: profile and memory workspace
5. Phase 4: grounded AI assistant
6. Phase 5: handover
7. Phase 6: emergency card
8. Phase 7: permissions and privacy
9. Phase 8: automation reliability
10. Phase 9: testing and placement readiness

Do not start the next phase until the current phase's acceptance check is satisfied and its result is recorded in `Memory.md`.
