import os, shutil

proj_dir = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\amazon-explainer'
dl_dir = r'C:\Users\Admin\Downloads\Amazone'

metadata_content = """# YOUTUBE METADATA: Why Can Amazon Ship Millions of Packages Every Day?

## 🎯 CATCHY & HIGH-CTR TITLES (Pick your favorite):
1. How Amazon Delivers Packages Before You Even Click Buy (The Invisible Machine) [RECOMMENDED]
2. The INSANE Engineering Behind Amazon's Next-Day Delivery
3. Why Amazon Warehouses Look Completely Chaotic (And Why It Works)
4. How Amazon Ships 10,000,000 Packages Every Single Day
5. Stop Thinking Amazon Is Fast. It's Actually Doing Something Far Crazier.

---

## 📝 YOUTUBE VIDEO DESCRIPTION (Copy & Paste):

Right now, somewhere near you, there is probably a brown cardboard box sitting on a doorstep. You have seen thousands of them. You have probably never once wondered how it actually got there.

Amazon ships billions of packages every year—which means millions on an ordinary Tuesday. Yet nobody applauds. Nobody notices. The box simply appears.

Most people think Amazon's speed comes from faster trucks, faster planes, and faster drivers. It doesn't. Speed is an illusion. The real reason Amazon can deliver almost anything to your doorstep in 24 hours rests on 3 counter-intuitive engineering secrets that started in 1994:

1. The "Chaotic" Shelf: Why Amazon warehouses deliberately store dog toys, toothbrushes, and books in the exact same bin.
2. Anticipatory Shipping: How machine-learning algorithms start moving your package toward your city days before you actually buy it.
3. The Logistics Relay: Why Amazon cargo planes are actually the smallest part of the whole operation, and how a fleet of orange robots deleted the single most expensive activity in modern logistics.

In this animated documentary, we pull back the curtain on the silent, invisible machine powering modern e-commerce.

🔔 Subscribe for more deep dives into the hidden systems, engineering secrets, and business logic that power the modern world!

---

### ⏳ CHAPTERS & TIMELINE:
00:00 - The Box on Your Doorstep
01:03 - The Real Problem: Finding, Not Speed
02:09 - 1994: When Books Were Simple
03:00 - The 2005 Prime Promise
03:40 - Kiva Robotics: The Shelf That Walks
04:43 - Why Amazon Works: The 3 Core Pillars
04:53 - Pillar 1: The Chaotic, Searchable Shelf
05:54 - What Happens When You Click 'Buy'
06:31 - The Quiet Hero: The Universal Barcode
07:09 - Pillar 2: The Forecast & Anticipatory Shipping
07:49 - Why Delivery Dates Change On Your Screen
08:16 - Pillar 3: The Logistics Relay Race
08:51 - Why Cargo Planes Are the Exception
09:29 - The Hardest Mile: Vans, Flex & Delivery Partners
10:12 - Fulfilment by Amazon (FBA) & Small Sellers
10:48 - The Human Cost: Who Feels the Speed?
11:13 - The Illusion: Why Distance Feels Like Magic
11:44 - Finishing the Journey (Outro)

---

### 🔍 IN THIS VIDEO, YOU’LL DISCOVER:
• Why organizing a warehouse by product category actually causes catastrophic bottlenecks
• How Amazon's $775M acquisition of Kiva Systems changed warehouse robotics forever
• The truth about "anticipatory shipping" patents and demand prediction
• Why the loudest part of Amazon (Prime Air planes) handles a tiny fraction of total volume
• The reality of the "Last Mile"—from Rivian electric vans to scooters navigating narrow lanes in India
• The human debate: when a system deletes every wasted second, who feels the pressure?

💬 Question of the day: What's the fastest delivery you've ever received from Amazon? Did it arrive in hours or overnight? Let us know in the comments!

#Amazon #Logistics #Engineering #SupplyChain #Business #Robotics #Documentary #HowItWorks #TechExplainer #Animation

---

## 🏷️ RECOMMENDED TAGS:
amazon logistics, how amazon works, amazon fulfillment center, amazon warehouse robots, kiva systems, anticipatory shipping, amazon prime delivery, how does amazon ship so fast, supply chain explainer, amazon delivery network, last mile delivery, rivian electric van, amazon flex, jeff bezos amazon history, fulfillment by amazon, FBA, animated documentary, stickman explainer, business documentary
"""

proj_meta = os.path.join(proj_dir, 'youtube_metadata.txt')
dl_meta = os.path.join(dl_dir, 'youtube_metadata.txt')

with open(proj_meta, 'w', encoding='utf-8') as f:
    f.write(metadata_content)

with open(dl_meta, 'w', encoding='utf-8') as f:
    f.write(metadata_content)

print(f"Metadata saved to:\n  {proj_meta}\n  {dl_meta}")
