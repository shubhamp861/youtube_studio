import os, subprocess, json, glob

def run(cmd):
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    return p.stdout.strip()

print("--- GPU ---")
print(run("nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv,noheader"))

print("--- DRIVE ---")
drive_mounted = os.path.exists("/content/drive/MyDrive")
print(f"Drive mounted: {drive_mounted}")
if drive_mounted:
    backup_path = "/content/drive/MyDrive/VoiceStudioBackup"
    print(f"Backup exists: {os.path.exists(backup_path)}")
    if os.path.exists(backup_path):
        print("Backup contents:", os.listdir(backup_path))

print("--- LOCAL CACHE ---")
print("Omnivoice:", os.path.exists("/root/.omnivoice"), os.listdir("/root/.omnivoice") if os.path.exists("/root/.omnivoice") else [])
hf_hub = "/root/.cache/huggingface/hub"
if os.path.exists(hf_hub):
    print("HF hub models:", os.listdir(hf_hub))
else:
    print("HF hub: not found")

print("--- PROCESSES ---")
ps = run("ps aux | grep -E 'bun|uv|cloudflared|python' | grep -v grep")
print(ps)

print("--- TUNNEL LOG ---")
if os.path.exists("/content/tunnel.log"):
    print(run("grep -o 'https://[-a-z0-9]*\\.trycloudflare\\.com' /content/tunnel.log | tail -n 1"))
else:
    print("No tunnel.log")

print("--- HEALTH CHECK ---")
print(run("curl -s http://localhost:3900/health || echo 'Backend not responding'"))
print(run("curl -s -I http://localhost:3901/ || echo 'Frontend not responding'"))
