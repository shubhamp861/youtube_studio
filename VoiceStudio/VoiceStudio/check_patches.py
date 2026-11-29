import os

def check_file(path, pattern):
    if not os.path.exists(path):
        return f"{path} NOT FOUND"
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        content = f.read()
    found = pattern in content
    return f"{path}: {'PATCHED' if found else 'NOT PATCHED'}"

base = "/content/VoiceStudio"
print(check_file(f"{base}/electron/vite.config.mjs", "allowedHosts"))
print(check_file(f"{base}/electron/src/renderer/index.html", "localStorage.setItem('omnivoice_setup_completed'"))
print(check_file(f"{base}/electron/src/renderer/index.html", "Content-Security-Policy"))
print(check_file(f"{base}/scripts/dev-backend.mjs", "0.0.0.0"))
