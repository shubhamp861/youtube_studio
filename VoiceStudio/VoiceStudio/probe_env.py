import os, subprocess, shutil

print("PATH tools:")
for t in ["uv", "bun", "cloudflared", "git"]:
    print(f"  {t}: {shutil.which(t)}")

print("Contents of /content:")
if os.path.exists("/content"):
    print(os.listdir("/content"))

if os.path.exists("/content/VoiceStudio"):
    print("VoiceStudio exists. Checking node_modules and .venv:")
    print("  node_modules:", os.path.exists("/content/VoiceStudio/node_modules"))
    print("  .venv:", os.path.exists("/content/VoiceStudio/.venv"))
    print("  .env:", os.path.exists("/content/VoiceStudio/.env"))
