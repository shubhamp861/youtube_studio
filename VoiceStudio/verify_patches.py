import re, os

base = "/content/VoiceStudio"

def check(file_rel, pattern):
    p = os.path.join(base, file_rel)
    if not os.path.exists(p):
        return f"{file_rel}: NOT FOUND"
    txt = open(p, "r", encoding="utf-8").read()
    return f"{file_rel}: {'FOUND' if pattern in txt else 'MISSING'}"

print(check("backend/core/auth.py", "return True"))
print(check("backend/core/csrf.py", "return True"))
print(check("backend/core/browser_guard.py", "return False"))
print(check("backend/main.py", "allow_origin_regex"))
print(check("electron/vite.web.config.ts", "allowedHosts: true"))
print(check("electron/src/renderer/index.html", "Content-Security-Policy"))
