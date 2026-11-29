import json

with open(r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer\final_timeline.json', 'r', encoding='utf-8') as f:
    timeline = json.load(f)

def fmt(sec):
    m = int(sec // 60)
    s = int(sec % 60)
    return f"{m:02d}:{s:02d}"

# Find scene timestamps by keyword
keywords = [
    ("The Secret in Luxury Perfume", "Right now, on your wrist"),
    ("Whale Vomit or Floating Gold?", "Everyone else calls it whale vomit"),
    ("The Legal Paradox", "In some countries, selling it is perfectly legal"),
    ("What Is Ambergris?", "The substance has a proper name"),
    ("Sperm Whales & Giant Squid", "It forms inside sperm whales"),
    ("How It Leaves the Whale (Not Vomit)", "For a long time, people assumed the whale vomited it"),
    ("The Alchemy of the Sea", "Over months, or years, sunlight, salt water"),
    ("Ancient Traditions & Pomanders", "Beachcombers who recognised it"),
    ("How Ambergris Named the Color Amber", "Here is something that will reframe a word"),
    ("The Whaling Goldmine", "Then came the whalers"),
    ("The Perfumer's Secret Fixative", "Then came modern perfumery"),
    ("Why It Costs More Than Gold", "In practice, a perfumer never sprays"),
    ("Reason 1: Pure Luck & Ocean Drifting", "The first is the ocean"),
    ("The Hot Needle Test & Yemen Fortune", "Finders have a simple test"),
    ("Reason 2: Time & Natural Chemistry", "The second is time"),
    ("Synthetic Copies vs The Real Thing", "Many people assume every luxury bottle"),
    ("Reason 3: The Law & The Black Market", "The third is the law"),
    ("The Border Divide (Legal vs Contraband)", "Yet the rules are not the same everywhere"),
    ("Incense, Culture & The Biology of Luxury", "Now, here is the part most people do not know"),
    ("The True Value of Ambergris", "So, next time you spray a perfume"),
    ("Closing Punchline & Outro", "Gold, you can mine")
]

print("Exact Chapter Timestamps:")
for label, kw in keywords:
    found = None
    for s in timeline:
        if kw.lower() in s['narration'].lower():
            found = s
            break
    if found:
        st = found['start_time']
        if label == "The Secret in Luxury Perfume":
            st = 0.0
        print(f"{fmt(st)} - {label}")
