import os, subprocess, time, re, sys

def run_cmd(cmd, cwd=None):
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True, cwd=cwd)
    return p.stdout.strip(), p.stderr.strip(), p.returncode

print("=== 1. Checking Google Drive ===")
drive_backup = "/content/drive/MyDrive/VoiceStudioBackup"
has_drive = os.path.exists("/content/drive/MyDrive")
has_backup = os.path.exists(f"{drive_backup}/huggingface") and os.path.exists(f"{drive_backup}/omnivoice")
print(f"Drive mounted: {has_drive}")
print(f"Backup exists: {has_backup}")

if has_backup:
    print("Restoring database & voices (~50s)...")
    out, err, code = run_cmd(f"rsync -av {drive_backup}/omnivoice/ /root/.omnivoice/")
    print("Omnivoice restore:", code)
    print("Restoring model weights...")
    out, err, code = run_cmd(f"rsync -av {drive_backup}/huggingface/ /root/.cache/huggingface/")
    print("HF restore:", code)
    
    # Inject onboarding bypass marker
    html_path = '/content/VoiceStudio/electron/src/renderer/index.html'
    if os.path.exists(html_path):
        with open(html_path, 'r', encoding='utf-8') as f:
            html = f.read()
        marker = "<script>try { localStorage.setItem('voicestudio.setup.complete.v1', '1'); localStorage.removeItem('voicestudio.setup.in-progress.v1'); } catch(e){}</script>"
        if "voicestudio.setup.complete.v1" not in html:
            html = html.replace("<head>", f"<head>\n    {marker}")
            with open(html_path, 'w', encoding='utf-8') as f:
                f.write(html)
            print("Injected onboarding bypass marker into index.html")
else:
    print("No backup restored (drive not mounted or backup missing).")

print("=== 2. Starting Cloudflare Tunnel ===")
run_cmd("pkill cloudflared || true")
if os.path.exists("/content/tunnel.log"):
    os.remove("/content/tunnel.log")

p_tunnel = subprocess.Popen(
    ["cloudflared", "tunnel", "--url", "http://localhost:3901", "--logfile", "/content/tunnel.log"],
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL
)

public_url = None
for _ in range(25):
    time.sleep(1)
    if os.path.exists("/content/tunnel.log"):
        with open("/content/tunnel.log", "r", encoding="utf-8", errors="ignore") as f:
            match = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", f.read())
            if match:
                public_url = match.group(0)
                break

print(f"Tunnel URL: {public_url}")

print("=== 3. Starting VoiceStudio (bun run dev:web) ===")
run_cmd("pkill -f 'dev-backend.mjs' || true")
run_cmd("pkill -f 'uvicorn' || true")
run_cmd("pkill -f 'vite' || true")

env = os.environ.copy()
env["PATH"] = f"/root/.cargo/bin:/root/.bun/bin:{env.get('PATH', '')}"
env["OMNIVOICE_DEVICE"] = "cuda"

with open("/content/voicestudio.log", "w", encoding="utf-8") as log_file:
    p_vs = subprocess.Popen(
        ["bun", "run", "dev:web"],
        cwd="/content/VoiceStudio",
        env=env,
        stdout=log_file,
        stderr=subprocess.STDOUT
    )

print(f"VoiceStudio launched with PID: {p_vs.pid}")

print("=== 4. Waiting for Health Checks ===")
backend_ready = False
frontend_ready = False

for i in range(40):
    time.sleep(2)
    # Check backend
    out, _, _ = run_cmd("curl -s http://localhost:3900/health")
    if "ok" in out.lower() or "cuda" in out.lower() or "status" in out.lower():
        backend_ready = True
    # Check frontend
    out_fe, _, _ = run_cmd("curl -s -I http://localhost:3901/")
    if "200" in out_fe:
        frontend_ready = True
    
    if backend_ready and frontend_ready:
        print(f"Both services healthy after {(i+1)*2}s!")
        break
    else:
        print(f"[{(i+1)*2}s] Backend: {backend_ready}, Frontend: {frontend_ready}")

print("=== Final Status ===")
print("Backend health:", run_cmd("curl -s http://localhost:3900/health")[0])
print("Public WebUI:", public_url)
print("Clone URL:", f"{public_url}/#/clone" if public_url else None)
print("Stories URL:", f"{public_url}/#/stories" if public_url else None)
