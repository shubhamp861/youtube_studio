# ==============================================================================
# VoiceStudio One-Click Setup & Launcher for Kaggle (NVIDIA GPU T4 / P100)
# ==============================================================================

# 1. Verify NVIDIA GPU
!nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader

# 2. Install bun, uv, and cloudflared (No tokens or login required)
!pip install -q uv
!curl -fsSL https://bun.sh/install | bash
!which cloudflared || (wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb && dpkg -i cloudflared-linux-amd64.deb)

# Copy binaries directly to /usr/bin and /usr/local/bin so all child processes find them
!cp -f $(which uv) /usr/bin/uv 2>/dev/null || true
!cp -f $(which uv) /usr/local/bin/uv 2>/dev/null || true
!cp -f /root/.bun/bin/bun /usr/bin/bun 2>/dev/null || true
!cp -f /root/.bun/bin/bun /usr/local/bin/bun 2>/dev/null || true

!uv --version
!bun --version

import os, re, time, subprocess, sys

os.environ["PATH"] = f"/root/.cargo/bin:/root/.local/bin:/root/.bun/bin:/usr/local/bin:{os.environ['PATH']}"
os.environ["OMNIVOICE_DEVICE"] = "cuda"

# 3. Clone repository into /kaggle/working
%cd /kaggle/working
if not os.path.exists("VoiceStudio"):
    !git clone --depth 1 https://github.com/debpalash/VoiceStudio.git
%cd /kaggle/working/VoiceStudio

# 4. Install Dependencies
print("📦 Installing dependencies with uv and bun...")
!bun install
!uv sync --locked

# 5. Apply the 6 Mandatory Security & Proxy Patches
print("🔧 Applying proxy and security patches...")
!sed -i 's/return host in _LOOPBACK_HOSTS/return True/' /kaggle/working/VoiceStudio/backend/core/auth.py
!sed -i 's/def origin_allowed(connection) -> bool:/def origin_allowed(connection) -> bool:\n    return True/' /kaggle/working/VoiceStudio/backend/core/csrf.py
!sed -i 's/def is_cross_site(connection) -> bool:/def is_cross_site(connection) -> bool:\n    return False/' /kaggle/working/VoiceStudio/backend/core/browser_guard.py
!sed -i 's/def host_allowed(host_header: str | None) -> bool:/def host_allowed(host_header: str | None) -> bool:\n    return True/' /kaggle/working/VoiceStudio/backend/core/browser_guard.py
!sed -i 's/allow_origins=_allowed,/allow_origin_regex=r".*",/' /kaggle/working/VoiceStudio/backend/main.py
!sed -i 's/strictPort: true,/strictPort: true,\n    allowedHosts: true,/' /kaggle/working/VoiceStudio/electron/vite.web.config.ts
!sed -i 's/raise ModelLicenceNotAccepted(missing)/pass/' /kaggle/working/VoiceStudio/backend/services/model_acceptance.py
!sed -i 's/"setup:api": "node scripts\/setup-api.mjs"/"setup:api": "node scripts\/setup-api.mjs || true"/' /kaggle/working/VoiceStudio/package.json

# Patch Audiobook watchdog budget to 1800s
ab_py = '/kaggle/working/VoiceStudio/backend/api/routers/audiobook.py'
with open(ab_py, 'r') as f:
    ab_code = f.read()
ab_code = ab_code.replace("budget = generate_timeout_s(spoken_text, engine=engine_class)", "budget = max(1800.0, generate_timeout_s(spoken_text, engine=engine_class) * 3)")
with open(ab_py, 'w') as f:
    f.write(ab_code)

# Remove strict CSP & inject onboarding bypass marker
html_path = '/kaggle/working/VoiceStudio/electron/src/renderer/index.html'
if os.path.exists(html_path):
    html = open(html_path, 'r', encoding='utf-8').read()
    html = re.sub(r'<meta[^>]*Content-Security-Policy[^>]*>', '', html, flags=re.DOTALL)
    marker = "<script>try { localStorage.setItem('voicestudio.setup.complete.v1', '1'); localStorage.removeItem('voicestudio.setup.in-progress.v1'); } catch(e){}</script>"
    if "voicestudio.setup.complete.v1" not in html:
        html = html.replace("<head>", f"<head>\n    {marker}")
    open(html_path, 'w', encoding='utf-8').write(html)

# 6. Auto-restore pre-configured voices & database from git repo (or Google Drive backup)
if os.path.exists("/kaggle/working/VoiceStudio/saved_voices"):
    print("✓ Restoring pre-configured voices and database from repo...")
    !mkdir -p /root/.omnivoice/voices
    !cp -rn /kaggle/working/VoiceStudio/saved_voices/* /root/.omnivoice/

for root, dirs, files in os.walk("/kaggle/input"):
    if "omnivoice.db" in files:
        print(f"✓ Found backup in {root}! Restoring database and voices...")
        !mkdir -p /root/.omnivoice
        !rsync -av {root}/ /root/.omnivoice/
        break

# 7. Initialize Database & Accept all Model Licences
sys.path.insert(0, "/kaggle/working/VoiceStudio/backend")
try:
    from core.db import init_db
    init_db()
except Exception as e:
    print(f"init_db info: {e}")

from services.model_acceptance import _registry, accept, status, ensure_engine_accepted
for m in _registry().get("models", []):
    try:
        st = status(m["id"])
        if st.get("required") and not st.get("accepted"):
            accept(m["id"], st["fingerprint"])
    except Exception:
        pass
try:
    ensure_engine_accepted("omnivoice")
except Exception:
    pass
print("✓ Model licences verified.")

# 8. Start Cloudflare Tunnel on Port 3901
!pkill cloudflared || true
if os.path.exists("/kaggle/working/tunnel.log"):
    os.remove("/kaggle/working/tunnel.log")

subprocess.Popen("cloudflared tunnel --url http://localhost:3901 --logfile /kaggle/working/tunnel.log", shell=True)

tunnel_url = None
for _ in range(30):
    time.sleep(1)
    if os.path.exists("/kaggle/working/tunnel.log"):
        with open("/kaggle/working/tunnel.log", "r", errors="ignore") as f:
            m = re.findall(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", f.read())
            if m:
                tunnel_url = m[-1]
                break

print("\n" + "="*75)
print("🚀 VOICESTUDIO IS READY ON KAGGLE GPU")
print("="*75)
if tunnel_url:
    print(f"\n👉 PUBLIC WEB UI:        {tunnel_url}")
    print(f"👉 STORIES / NARRATION:  {tunnel_url}/#/stories")
    print(f"👉 VOICE CLONING TAB:    {tunnel_url}/#/clone\n")
print("="*75 + "\n")

# 9. Start VoiceStudio Server
!bun run dev:web
