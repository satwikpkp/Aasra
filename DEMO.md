# CareLoop Placement Demo Script

This 5-minute script demonstrates the core value of CareLoop to an interviewer or reviewer. It proves the app's ability to safely ingest care facts, answer grounded questions, generate handovers, and securely share access with a caregiver.

**Prerequisites:**
1. The backend is running locally (uvicorn main:app --reload --host 0.0.0.0 --port 8000).
2. The Expo frontend is running on a device or simulator.
3. You have run python backend/scripts/seed_demo.py to populate a demo profile, or you are ready to create a fresh one.

---

### Step 1: Parent Onboarding & Memory Entry (1 min)
1. Open the app and select **Parent / Admin**.
2. Create a profile for "Alex (Demo)" if not using the seed script.
3. Go to the **Care Memory** tab.
4. Add a new care fact:
   - *Text*: "Alex takes 2 puffs of Aerovent inhaler every morning at 8:00 AM."
   - *Category*: Medication
   - *Important*: Toggle ON
5. **Talking point**: "Instead of a static form, CareLoop uses Mem0 Cloud to store discrete care facts. It acts as a semantic memory base."

### Step 2: Grounded AI Assistant (1 min)
1. Go to the **Home** tab and open the **Care Assistant**.
2. Ask: "What time does Alex need the inhaler?"
3. Observe the response explicitly citing the care memory.
4. Ask: "What is Alex's favorite food?"
5. Observe the fallback response: "I don't have that information in the care profile yet."
6. **Talking point**: "The assistant uses Groq and Mem0 to answer questions strictly from saved facts. If it doesn't know, it refuses to guess, preventing dangerous AI hallucinations."

### Step 3: Shift Handover (1 min)
1. Go to the **Handover** tab.
2. Tap **Refresh** to generate a new handover.
3. Observe the structured briefing with "Watch-outs" (the inhaler fact).
4. **Talking point**: "The app automatically generates a shift briefing for caregivers. It uses an idempotency cache so it only hits the LLM when the underlying memory has actually changed."

### Step 4: Secure Caregiver Access (1 min)
1. Go to the **Access** tab.
2. Tap **Create Caregiver Link**.
3. **Talking point**: "CareLoop doesn't force caregivers to make accounts. We generate a secure, tokenized invite link."
4. Copy the link. 
5. Open the app in a second simulator (or clear app data), and select **Caregiver**.
6. Paste the token and enter a name (e.g., "Sarah").

### Step 5: Caregiver Experience & Revocation (1 min)
1. As the caregiver, view the **Handover** and the **Emergency Card**.
2. **Talking point**: "The caregiver gets a session secret bounded by a TTL. They can't edit parent data, only view it."
3. Switch back to the **Parent** app.
4. Tap **Revoke Access** on Sarah's active session.
5. Switch back to the **Caregiver** app and attempt to refresh the handover.
6. Observe the immediate access denied error.
7. **Talking point**: "Revocation instantly clears the session secret in Firestore, cutting off access even before the token expires."
