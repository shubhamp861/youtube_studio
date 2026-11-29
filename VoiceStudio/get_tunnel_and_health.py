import os, subprocess, re, time

def run(cmd):
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    return p.stdout.strip()

print("--- CLOUDFLARED PROCESS ---")
print(run("ps aux | grep cloudflared | grep -v grep"))

print("--- TUNNEL LOG CONTENT ---")
if os.path.exists("/content/tunnel.log"):
    txt = open("/content/tunnel.log", "r", encoding="utf-8", errors="ignore").read()
    print("Tunnel log length:", len(txt))
    print(txt[-500:] if len(txt) > 500 else txt)
    m = re.findall(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", txt)
    print("Matched URLs:", m)
else:
    print("No tunnel.log found!")

print("--- BACKEND HEALTH ---")
print(run("curl -s http://localhost:3900/health"))

print("--- FRONTEND RESPONSE ---")
print(run("curl -s -I http://localhost:3901/ | head -n 5"))
