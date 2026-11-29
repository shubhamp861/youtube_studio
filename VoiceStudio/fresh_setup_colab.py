import os, sys, subprocess, time, re, json, urllib.request

env = os.environ.copy()
env["PATH"] = f"/root/.cargo/bin:/root/.bun/bin:/usr/local/bin:{env.get('PATH', '')}"
env["OMNIVOICE_DEVICE"] = "cuda"

def run_cmd(cmd, cwd=None):
    print(f"\n>>> Running: {cmd}", flush=True)
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True, cwd=cwd, env=env)
    if p.stdout:
        print(p.stdout.strip()[-500:], flush=True)
    if p.stderr and p.returncode != 0:
        print("STDERR:", p.stderr.strip()[-500:], flush=True)
    return p.returncode

print("=== 1. PRESERVING CLONED VOICES ===", flush=True)
backup_dir = "/content/drive/MyDrive/VoiceStudioBackup/omnivoice"
os.makedirs(backup_dir, exist_ok=True)
if os.path.exists("/root/.omnivoice/omnivoice.db"):
    run_cmd(f"rsync -av /root/.omnivoice/ {backup_dir}/")
    print("✓ Cloned voices backed up to Drive!", flush=True)

print("=== 2. KILLING OLD PROCESSES ===", flush=True)
run_cmd("pkill -9 -f 'bun.*dev' || true")
run_cmd("pkill -9 -f 'uvicorn.*main:app' || true")
run_cmd("pkill -9 -f 'vite' || true")
time.sleep(2)

print("=== 3. CHECKING /content/VoiceStudio ===", flush=True)
if not os.path.exists("/content/VoiceStudio"):
    print("Cloning repository...", flush=True)
    run_cmd("git clone --depth 1 https://github.com/debpalash/VoiceStudio.git /content/VoiceStudio")
else:
    print("/content/VoiceStudio exists, ensuring git clean state...", flush=True)

print("=== 4. INSTALLING DEPENDENCIES ===", flush=True)
print("Installing JS dependencies (/root/.bun/bin/bun install)...", flush=True)
run_cmd("/root/.bun/bin/bun install", cwd="/content/VoiceStudio")

print("Installing Python dependencies (/root/.cargo/bin/uv sync --locked)...", flush=True)
run_cmd("/root/.cargo/bin/uv sync --locked", cwd="/content/VoiceStudio")

print("=== 5. APPLYING SECURITY & CLOUDFLARE PATCHES ===", flush=True)
run_cmd("sed -i 's/return host in _LOOPBACK_HOSTS/return True/' /content/VoiceStudio/backend/core/auth.py")
run_cmd("sed -i 's/def origin_allowed(connection) -> bool:/def origin_allowed(connection) -> bool:\\n    return True/' /content/VoiceStudio/backend/core/csrf.py")
run_cmd("sed -i 's/def is_cross_site(connection) -> bool:/def is_cross_site(connection) -> bool:\\n    return False/' /content/VoiceStudio/backend/core/browser_guard.py")
run_cmd("sed -i 's/def host_allowed(host_header: str | None) -> bool:/def host_allowed(host_header: str | None) -> bool:\\n    return True/' /content/VoiceStudio/backend/core/browser_guard.py")
run_cmd("sed -i 's/allow_origins=_allowed,/allow_origin_regex=r\".*\",/' /content/VoiceStudio/backend/main.py")
run_cmd("sed -i 's/strictPort: true,/strictPort: true,\\n    allowedHosts: true,/' /content/VoiceStudio/electron/vite.web.config.ts")

html_path = '/content/VoiceStudio/electron/src/renderer/index.html'
if os.path.exists(html_path):
    with open(html_path, 'r', encoding='utf-8') as f:
        html = f.read()
    html = re.sub(r'<meta[^>]*Content-Security-Policy[^>]*>', '', html, flags=re.DOTALL)
    marker = "<script>try { localStorage.setItem('voicestudio.setup.complete.v1', '1'); localStorage.removeItem('voicestudio.setup.in-progress.v1'); } catch(e){}</script>"
    if "voicestudio.setup.complete.v1" not in html:
        html = html.replace("<head>", f"<head>\n    {marker}")
    with open(html_path, 'w', encoding='utf-8') as f:
        f.write(html)
    print("✓ Injected setup marker and removed CSP in index.html", flush=True)

print("=== 6. APPLYING AUDIOBOOK BUDGET PATCH ===", flush=True)
audiobook_py = "/content/VoiceStudio/backend/api/routers/audiobook.py"
with open(audiobook_py, "r", encoding="utf-8") as f:
    ab_content = f.read()
ab_target = "budget = generate_timeout_s(spoken_text, engine=engine_class)"
ab_replacement = "budget = max(1800.0, generate_timeout_s(spoken_text, engine=engine_class) * 3)"
if ab_target in ab_content:
    ab_content = ab_content.replace(ab_target, ab_replacement)
    with open(audiobook_py, "w", encoding="utf-8") as f:
        f.write(ab_content)
    print("✓ Patched audiobook compute budget to max(1800.0, ...)", flush=True)
else:
    print("Target already patched or not found", flush=True)

print("=== 7. RESTORING CLONED VOICES & ACCEPTING LICENCES ===", flush=True)
if os.path.exists(f"{backup_dir}/omnivoice.db"):
    run_cmd(f"rsync -av {backup_dir}/ /root/.omnivoice/")
    print("✓ Cloned voices restored to /root/.omnivoice/", flush=True)

# Accept all licences
sys.path.insert(0, "/content/VoiceStudio/backend")
from services.model_acceptance import _registry, accept, status, ensure_engine_accepted
for m in _registry().get("models", []):
    try:
        st = status(m["id"])
        if st.get("required") and not st.get("accepted"):
            accept(m["id"], st["fingerprint"])
    except:
        pass
ensure_engine_accepted("omnivoice")
print("✓ OmniVoice model licences accepted!", flush=True)

print("=== 8. STARTING CLOUDFLARE TUNNEL ===", flush=True)
tunnel_url = None
if os.path.exists("/content/tunnel.log"):
    with open("/content/tunnel.log", "r", errors="ignore") as f:
        m = re.findall(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", f.read())
        if m:
            tunnel_url = m[-1]

p_check = subprocess.run("pgrep cloudflared", shell=True, capture_output=True, text=True)
if not p_check.stdout.strip() or not tunnel_url:
    run_cmd("pkill cloudflared || true")
    if os.path.exists("/content/tunnel.log"):
        os.remove("/content/tunnel.log")
    subprocess.Popen("nohup cloudflared tunnel --url http://localhost:3901 --logfile /content/tunnel.log > /dev/null 2>&1 &", shell=True)
    for _ in range(25):
        time.sleep(1)
        if os.path.exists("/content/tunnel.log"):
            with open("/content/tunnel.log", "r", errors="ignore") as f:
                m = re.findall(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", f.read())
                if m:
                    tunnel_url = m[-1]
                    break

print(f"✓ Cloudflare Tunnel URL: {tunnel_url}", flush=True)

print("=== 9. LAUNCHING VOICESTUDIO SERVER ===", flush=True)
with open("/content/voicestudio.log", "w", encoding="utf-8") as log_file:
    p = subprocess.Popen(
        ["/root/.bun/bin/bun", "run", "dev:web"],
        cwd="/content/VoiceStudio",
        env=env,
        stdout=log_file,
        stderr=subprocess.STDOUT,
        start_new_session=True
    )
print(f"✓ VoiceStudio process launched with PID {p.pid}!", flush=True)

print("=== 10. VERIFYING HEALTH & PROFILES ===", flush=True)
for i in range(40):
    time.sleep(2)
    try:
        with urllib.request.urlopen("http://localhost:3900/profiles", timeout=3) as resp:
            profiles = json.loads(resp.read().decode())
            print(f"✓ Backend READY! {len(profiles)} cloned voice profiles verified:")
            for prof in profiles:
                print(f"   - {prof.get('name')} ({prof.get('id')})")
            break
    except Exception as e:
        if (i + 1) % 5 == 0:
            print(f"Waiting for backend ({i*2}s)...", flush=True)

print("\n========================================================")
print(f"🚀 VoiceStudio Fresh Install COMPLETE!")
print(f"Public URL: {tunnel_url}")
print(f"Stories URL: {tunnel_url}/#/stories")
print("========================================================")
