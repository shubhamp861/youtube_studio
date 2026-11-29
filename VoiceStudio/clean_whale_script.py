import re, os

raw_path = r"C:\Drive-D\git_repo\VoiceStudio\___project\whale\script.txt"
clean_path = r"C:\Drive-D\git_repo\VoiceStudio\___project\whale\script_clean.txt"

with open(raw_path, "r", encoding="utf-8") as f:
    text = f.read()

# 1. Remove comments and horizontal rules
lines = []
for line in text.splitlines():
    stripped = line.strip()
    if stripped.startswith("#") or stripped == "---":
        continue
    lines.append(line)

cleaned_text = "\n".join(lines)

# 2. Remove all bracket stage directions [Tone: ...], [Pause], etc.
cleaned_text = re.sub(r"\[.*?\]", "", cleaned_text)

# 3. Clean up whitespace: collapse multiple spaces on a line, but keep paragraph breaks
paragraphs = []
for block in cleaned_text.split("\n\n"):
    block_clean = re.sub(r"\s+", " ", block).strip()
    if block_clean:
        paragraphs.append(block_clean)

final_text = "\n\n".join(paragraphs)

with open(clean_path, "w", encoding="utf-8") as f:
    f.write(final_text)

print(f"Cleaned script saved to {clean_path}")
print(f"Total paragraphs: {len(paragraphs)}")
print(f"Total words: {len(final_text.split())}")
print("\n--- FIRST 3 PARAGRAPHS PREVIEW ---")
for p in paragraphs[:3]:
    print("•", p[:120], "...")
