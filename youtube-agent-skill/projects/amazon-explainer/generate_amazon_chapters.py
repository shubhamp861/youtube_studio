import os, json

proj_dir = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\amazon-explainer'
timeline_path = os.path.join(proj_dir, 'final_timeline.json')

with open(timeline_path, 'r') as f:
    timeline = json.load(f)

# Find timestamp for specific scene numbers
def get_tc(scene_num):
    sec = timeline[scene_num - 1]['start']
    m = int(sec // 60)
    s = int(sec % 60)
    return f"{m:02d}:{s:02d}"

chapters = [
    (1, "The Box on Your Doorstep"),
    (13, "The Real Problem: Finding, Not Speed"),
    (26, "1994: When Books Were Simple"),
    (36, "The 2005 Prime Promise"),
    (43, "Kiva Robotics: The Shelf That Walks"),
    (54, "Why Amazon Works: The 3 Core Pillars"),
    (56, "Pillar 1: The Chaotic, Searchable Shelf"),
    (67, "What Happens When You Click 'Buy'"),
    (74, "The Quiet Hero: The Universal Barcode"),
    (81, "Pillar 2: The Forecast & Anticipatory Shipping"),
    (88, "Why Delivery Dates Change On Your Screen"),
    (92, "Pillar 3: The Logistics Relay Race"),
    (98, "Why Cargo Planes Are the Exception"),
    (104, "The Hardest Mile: Vans, Flex & Delivery Partners"),
    (111, "Fulfilment by Amazon (FBA) & Small Sellers"),
    (116, "The Human Cost: Who Feels the Speed?"),
    (121, "The Illusion: Why Distance Feels Like Magic"),
    (126, "Finishing the Journey (Outro)")
]

out = ["# YOUTUBE CHAPTERS & TIMELINE:\n"]
for s_num, title in chapters:
    tc = get_tc(s_num)
    out.append(f"{tc} - {title}")

chapters_text = '\n'.join(out)
print(chapters_text)

with open(os.path.join(proj_dir, 'chapters.txt'), 'w', encoding='utf-8') as f:
    f.write(chapters_text)
