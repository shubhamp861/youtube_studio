# Clean Arrival script properly by lines
arrival_in = "___project/arrival/script.txt"
arrival_out = "___project/arrival/script_clean.txt"

with open(arrival_in, "r", encoding="utf-8") as f:
    lines = [l.strip() for l in f if l.strip()]

headers_to_remove = {
    "Opening",
    "Concept primer",
    "Key facts before the story",
    "Story",
    "Ending",
    "Outro"
}

clean_paras = [l for l in lines if l not in headers_to_remove]
arrival_final = "\n\n".join(clean_paras)

with open(arrival_out, "w", encoding="utf-8") as f:
    f.write(arrival_final)

print(f"Arrival script cleaned: {len(clean_paras)} paragraphs, {len(arrival_final)} chars.")
