import os

path = "/content/VoiceStudio/backend/api/routers/audiobook.py"
with open(path, "r", encoding="utf-8") as f:
    content = f.read()

target = "budget = generate_timeout_s(spoken_text, engine=engine_class)"
replacement = "budget = max(1800.0, generate_timeout_s(spoken_text, engine=engine_class) * 3)"

if target in content:
    content = content.replace(target, replacement)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)
    print("SUCCESS: Patched budget to max(1800.0, ...)")
else:
    print("Target already patched or not found.")
