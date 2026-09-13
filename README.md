<div align="center">

# Aasra

**Aasra is an AI-powered care-management platform that turns a child or dependent’s medical history, routines, and behavioral notes into a secure, searchable care memory, giving trusted caregivers temporary access to the exact instructions they need without requiring an account.**

**Audience**: Families managing a child or dependent’s care, plus trusted babysitters, nannies, relatives, and short-term caregivers.  
**Maintainer**: @satwikpkp

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?style=flat-square&logo=fastapi)](https://fastapi.tiangolo.com)
[![Expo](https://img.shields.io/badge/Mobile-Expo%20SDK%2056-000020?style=flat-square&logo=expo)](https://expo.dev)
[![Mem0](https://img.shields.io/badge/Memory-Mem0%20Cloud-6366F1?style=flat-square)](https://mem0.ai)
[![Groq](https://img.shields.io/badge/LLM-Groq%20%20-F55036?style=flat-square)](https://groq.com)
[![Firebase](https://img.shields.io/badge/DB-Firebase%20%2B%20Firestore-FFCA28?style=flat-square&logo=firebase)](https://firebase.google.com)

</div>


## Features

1. **AI Care Memory** — text, voice, and document-based care updates; semantic organization of routines, allergies, medication, preferences, and behavioural notes.
2. **Grounded Care Q&A** — answers based on recorded family care information, e.g. “What should I know before bedtime?”
3. **Shift Handover Briefings** — current routines, pending tasks, updates, and watch-outs.
4. **Emergency Card** — parent-controlled allergies, medication instructions, conditions, and contacts.
5. **Secure Caregiver Access** — revocable token links, no account requirement, session-bound access.

---

## Automation Reliability & State Machines

Aasra ensures data integrity during poor connectivity or app crashes by implementing strict idempotency, caching, and bounded retries.

### State Machines

| Flow | Idle | Validating | Processing | Success | Partial Success | Retryable Failure | Permanent Failure | Cancelled / Expired |
|---|---|---|---|---|---|---|---|---|
| **AI Chat** | Awaiting query | Checking auth | Groq / Mem0 processing | Fact returned | N/A | Provider timeout (HTTP 502) | Provider bad request (HTTP 502) | Client aborts |
| **Handover** | Cache valid | Checking auth | Re-generating via Groq | Updated cache | N/A | Provider timeout (returns fallback) | Provider bad request (returns fallback) | N/A |
| **Voice Ingest** | Awaiting audio | Validating audio | Whisper STT -> Mem0 | Saved & cached | Audio parsed, no memory saved | Provider timeout (HTTP 502) | Format invalid (HTTP 422) | N/A |
| **Document OCR** | Awaiting file | Validating image | OCR extraction | Text extracted | Image too blurred to read | Provider timeout (HTTP 502) | Unsupported format (HTTP 422) | N/A |
| **Memory Write** | Awaiting input | Checking auth | Formatting & Mem0 saving | Saved | N/A | Provider timeout (HTTP 502) | Bad request (HTTP 422) | Idempotency lock timeout |

### Reliability Guarantees

- **Idempotency**: All writes (memory, voice, upload) require an `Idempotency-Key` header. In-flight requests lock on the key. If a retry matches a key that already succeeded, the backend replays the successful 200 OK without duplicating facts in Mem0.
- **Handover Deduplication**: The handover generation checks `handover_version == memory_version` in Firestore. It will only hit Groq when facts have changed, mitigating concurrent pull-to-refresh costs.
- **Bounded Retries**: Safe provider timeouts (Groq/Mem0) are retried once via `retry_once` before bubbling up `502 Bad Gateway`. Client-side `4xx` errors are never retried.
- **Ops Logging**: Core flows emit structured logs `logger.info("event=remember_saved profile_id=... chars=...")` without leaking tokens, patient text, or medical data.

---

## Architecture

```mermaid
graph TD
    subgraph Frontend [Expo App - React Native]
        P[Parent App]
        C[Caregiver App]
    end

    subgraph Backend [FastAPI]
        API[REST API Router]
        CM[Care Memory Service]
        API --> CM
    end

    subgraph External [Cloud Services]
        FB[(Firebase Auth & Firestore)]
        M0[(Mem0 Cloud)]
        GQ[Groq LLM / Whisper]
    end

    P -->|Admin Token| API
    C -->|Session Secret| API
    CM -->|State & Auth| FB
    CM -->|Semantic Facts| M0
    CM -->|Phrasing & Transcribe| GQ
```

### Key Trade-offs
- **Mem0 over Custom Vector DB**: We chose Mem0 because it handles chunking, embedding, and hybrid search automatically, saving significant backend complexity for care-memory storage.
- **Firebase for Auth & State**: Firebase provides reliable token verification and real-time capable data stores out-of-the-box, letting us focus on the AI integrations rather than building a custom user table and session management system.

---



## Getting Started

### Prerequisites

- Python 3.11 or later
- Node.js 18 or later
- Expo Go on an iOS or Android device
- A Firebase project with Firestore enabled and a configured Firestore database.
- API keys for Mem0 Cloud and Groq

### Backend

```bash
cd backend

python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # macOS / Linux

pip install -r requirements.txt

cp .env.example .env
# Fill in all required values — see the Environment Variables table below

uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### Frontend

```bash
cd frontend

npm install

# Set the backend URL in the frontend environment file
# Use your machine's local network IP, not localhost, so the device can reach it
echo "EXPO_PUBLIC_API_URL=http://192.168.x.x:8000" > .env

npx expo start --clear
# Scan the QR code with Expo Go
```

---

## Environment Variables

### `backend/.env`

| Variable | Required | Description |
|---|---|---|
| `MEM0_API_KEY` | Yes | Mem0 Cloud API key — [app.mem0.ai](https://app.mem0.ai) |
| `GROQ_API_KEY` | Yes | Groq API key — [console.groq.com](https://console.groq.com) |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | Yes | Path to the Firebase service account JSON file |
| `GROQ_LLM_MODEL` | No | LLM model for response phrasing. Default: `openai/gpt-oss-20b` |
| `GROQ_WHISPER_MODEL` | No | Whisper model for voice transcription. Default: `whisper-large-v3-turbo` |
| `CAREGIVER_LINK_BASE_URL` | No | Deep link base for caregiver token URLs. Default: `<your-app-scheme>://c` |
| `CAREGIVER_LINK_TTL_HOURS` | No | Hours until an unused or in-use invite expires. Default: `168` (7 days). |
| `CAREGIVER_SESSION_TTL_HOURS` | No | Hours a started caregiver shift remains valid. Default: `12`. |
| `CORS_ORIGINS` | No | Comma-separated browser origins allowed by CORS. Default: localhost Expo web ports `8081`–`8083` and `19006`. Native Expo Go does not use CORS. |

### `frontend/.env`

| Variable | Required | Description |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | Yes | URL of the running FastAPI backend, e.g. `http://192.168.1.10:8000` |

---

## App Flows

### Parent

1. Create an account and set up a care profile for your child.
2. Add care memories by voice or text — medications, allergies, routines, incidents.
3. Upload medical records (PDF or image); text is extracted and saved to memory automatically.
4. Write the emergency card — exactly what caregivers will see, no AI paraphrasing.
5. Generate a caregiver link and share it. Revoke it at any time.
6. Review the shift handover summary and test the assistant from the dashboard.

### Caregiver

1. Tap the link the parent shared, or paste the token manually.
2. Enter your name — the session is registered and a shift session secret is issued. The invite link cannot be reused from another device after that; ask the parent for a new link if needed.
3. Read the shift handover briefing before starting.
4. Use the assistant to ask questions about the child's care during the shift.
5. Open the emergency card for instant access to critical information.
6. End shift from the profile screen or the side menu.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Mobile app | Expo SDK 56 (React Native) |
| Navigation | Expo Router v4 (file-based) |
| Backend | FastAPI + Uvicorn |
| Care memory | Mem0 Cloud — semantic storage and search |
| LLM phrasing | Groq — openai/gpt-oss-20b |
| Voice transcription | Groq — Whisper Large v3 Turbo |
| Authentication | Firebase Authentication (admin users only) |
| App state | Firestore (profiles, caregiver links, handover cache) |
| OCR | pypdf (PDF text extraction) + Groq vision (image OCR) |

---

## Project Structure

```
aasra/
├── backend/
│   ├── config.py
│   ├── main.py
│   ├── requirements.txt
│   ├── models/
│   │   └── schemas.py
│   ├── routes/
│   │   ├── profiles.py
│   │   ├── memory.py
│   │   ├── voice.py
│   │   ├── care.py
│   │   ├── links.py
│   │   ├── caregiver.py
│   │   └── upload.py
│   └── services/
│       ├── mem0.py
│       ├── groq.py
│       ├── firebase.py
│       ├── ocr.py
│       └── care_memory.py
│
└── frontend/
    ├── assets/
    │   ├── logo.png
    │   └── logo_with_name.png
    └── src/
        ├── app/
        │   ├── (admin)/        — parent screens
        │   ├── (caregiver)/    — caregiver screens
        │   ├── (auth)/         — login and sign-up
        │   └── onboarding/     — first-run flow
        ├── components/
        ├── constants/          — design tokens (theme.ts)
        ├── context/            — SessionContext
        └── services/
            ├── api.ts          — all backend calls
            └── cache.ts        — AsyncStorage cache for handover and emergency card
```

---

## Security

- Caregiver invite tokens are hashed at rest. The full invite is returned once at creation so a parent can share it; list views return a masked preview only.
- After a caregiver starts a shift, access requires the invite token plus a server-issued session secret. Sessions expire (`CAREGIVER_SESSION_TTL_HOURS`). Invites expire (`CAREGIVER_LINK_TTL_HOURS`).
- Revoking a link clears the session secret immediately. The next caregiver request fails on the server.
- Admin APIs require a verified Firebase ID token (`Authorization: Bearer`). Missing and not-owned profiles both return 404 so callers cannot probe private profiles.
- Caregiver routes cannot write parent-owned data (memory, uploads, emergency card).
- Caregiver error messages do not reveal whether a profile exists.
- Browser CORS is limited to origins listed in `CORS_ORIGINS`.
- Caregivers do not have accounts.
- API keys and the Firebase service account file are excluded from version control via `.gitignore`.

---

## License

MIT
