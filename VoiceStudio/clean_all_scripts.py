import os, re

# 1. Clean Amazon script
amazon_in = "___project/Amazone/amazon_script.txt"
amazon_out = "___project/Amazone/script_clean.txt"

with open(amazon_in, "r", encoding="utf-8") as f:
    text = f.read()

# Strip title and dashes
lines = text.splitlines()
clean_lines = []
for line in lines:
    stripped = line.strip()
    if stripped.startswith("TITLE:") or stripped == "---":
        continue
    clean_lines.append(line)

amazon_clean = "\n".join(clean_lines).strip()
# Ensure paragraphs are separated cleanly
paras = [p.strip() for p in amazon_clean.split("\n\n") if p.strip()]
amazon_final = "\n\n".join(paras)

with open(amazon_out, "w", encoding="utf-8") as f:
    f.write(amazon_final)

print(f"Amazon script cleaned: {len(paras)} paragraphs, {len(amazon_final)} chars.")

# 2. Clean Arrival script
arrival_in = "___project/arrival/script.txt"
arrival_out = "___project/arrival/script_clean.txt"

with open(arrival_in, "r", encoding="utf-8") as f:
    text = f.read()

headers_to_remove = [
    "Opening",
    "Concept primer",
    "Key facts before the story",
    "Story",
    "Ending",
    "Outro"
]

lines = text.splitlines()
clean_lines = []
for line in lines:
    stripped = line.strip()
    if stripped in headers_to_remove:
        continue
    clean_lines.append(line)

arrival_clean = "\n".join(clean_lines).strip()
paras = [p.strip() for p in arrival_clean.split("\n\n") if p.strip()]
arrival_final = "\n\n".join(paras)

with open(arrival_out, "w", encoding="utf-8") as f:
    f.write(arrival_final)

print(f"Arrival script cleaned: {len(paras)} paragraphs, {len(arrival_final)} chars.")

# 3. Check Whale script
whale_in = "___project/whale/script_clean.txt"
with open(whale_in, "r", encoding="utf-8") as f:
    wparas = [p.strip() for p in f.read().split("\n\n") if p.strip()]
print(f"Whale script verified: {len(wparas)} paragraphs.")
