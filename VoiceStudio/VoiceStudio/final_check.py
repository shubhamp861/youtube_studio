import subprocess, json

print("=== BACKEND HEALTH ===")
p_be = subprocess.run("curl -s http://localhost:3900/health", shell=True, capture_output=True, text=True)
print(p_be.stdout.strip())

print("\n=== VOICES API CHECK ===")
p_voices = subprocess.run("curl -s http://localhost:3900/api/voices/profiles", shell=True, capture_output=True, text=True)
print("Voices API response:")
try:
    data = json.loads(p_voices.stdout)
    if isinstance(data, list):
        print(f"Total profiles: {len(data)}")
        for v in data:
            print(" - Voice:", v.get("name"), "| ID:", v.get("id"))
    elif isinstance(data, dict):
        items = data.get("profiles", data.get("items", []))
        print(f"Total profiles: {len(items)}")
        for v in items:
            print(" - Voice:", v.get("name"), "| ID:", v.get("id"))
    else:
        print(data)
except Exception as e:
    print("Raw output:", p_voices.stdout[:300])

print("\n=== CLOUDFLARED TUNNEL ===")
p_tun = subprocess.run("ps aux | grep cloudflared | grep -v grep", shell=True, capture_output=True, text=True)
print(p_tun.stdout.strip())
