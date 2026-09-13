import asyncio
import os
import sys

# Ensure backend root is in python path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services import firebase, care_memory

async def seed_demo():
    print("Seeding fictional demo profile...")
    profile_id = "demo_profile_123"
    
    # 1. Create Profile
    await firebase.set_profile(profile_id, "Alex (Demo)", "demo_admin_uid")
    print(f"Created profile {profile_id}")
    
    # 2. Add fictional care memories
    memories = [
        ("Alex takes 2 puffs of Aerovent inhaler every morning at 8:00 AM.", "medication", True),
        ("Alex is allergic to fictional peanuts (NuttyBars).", "symptom", True),
        ("Alex likes to watch cartoons before bed.", "routine", False)
    ]
    
    for text, category, important in memories:
        print(f"Adding memory: {text}")
        await care_memory.remember_for_profile(
            profile_id, text, category=category, important=important, source="Demo Seed"
        )
    
    # 3. Generate initial handover
    print("Generating handover...")
    await care_memory.generate_handover(profile_id, refresh=True)
    
    print("Demo seed complete!")

if __name__ == "__main__":
    asyncio.run(seed_demo())
