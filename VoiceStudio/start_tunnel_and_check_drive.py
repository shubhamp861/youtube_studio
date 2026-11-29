import os, subprocess, time, re

# Kill old cloudflared
subprocess.run("pkill -9 cloudflared", shell=True)
if os.path.exists("/content/tunnel.log"):
    os.remove("/content/tunnel.log")

# Launch with nohup in new session
subprocess.Popen(
    "nohup cloudflared tunnel --url http://localhost:3901 --logfile /content/tunnel.log > /dev/null 2>&1 &",
    shell=True,
    preexec_fn=os.setpgrp
)

public_url = None
for i in range(20):
    time.sleep(1)
    if os.path.exists("/content/tunnel.log"):
        with open("/content/tunnel.log", "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
            match = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", content)
            if match:
                public_url = match.group(0)
                break

print("=== CLOUDFLARED ===")
print("Public URL:", public_url)

print("=== DRIVE ===")
drive_mounted = os.path.exists("/content/drive/MyDrive")
print("Drive mounted:", drive_mounted)
if drive_mounted:
    backup_path = "/content/drive/MyDrive/VoiceStudioBackup"
    print("Backup exists:", os.path.exists(backup_path))
    if os.path.exists(backup_path):
        print("Backup contents:", os.listdir(backup_path))

print("=== STATUS ===")
p_status = subprocess.run("curl -s http://localhost:3900/health", shell=True, capture_output=True, text=True)
print("Backend health:", p_status.stdout.strip())
