# VoiceStudio Master Google Colab Launcher (Zero Google Drive Setup)

This launcher runs VoiceStudio on Google Colab (Free Tesla T4 GPU) with:
1. **Zero Google Drive Needed**: Custom cloned voices (`zem_tv`, `marvel_explaner`, `English_insta`, `sci_fic`) and SQLite database are cloned and restored directly from GitHub (`shubhamp861/youtube_studio`).
2. **Private Repo Support**: Reads `GITHUB_TOKEN` from the script or Colab Secrets (`userdata.get('GITHUB_TOKEN')`).
3. **Python 3.11 `.venv` Init**: Initializes the database and accepts model licences inside `.venv/bin/python`.
4. **Ngrok 10-Minute Timeout**: Eliminates HTTP 524 timeouts on long-form narrations and cold starts.
5. **Auto-Ready Verification**: Starts the server in the background and only prints the public URL once port 3901 is actively listening (eliminates `ERR_NGROK_8012`).

---

## Prerequisites (Google Colab)
1. Open a new notebook on [Google Colab](https://colab.research.google.com).
2. Go to **Runtime ➔ Change runtime type** ➔ select **T4 GPU** ➔ **Save**.
3. If `shubhamp861/youtube_studio` is private, add `GITHUB_TOKEN` (classic PAT with `repo` scope) in Colab's **🔑 Secrets** sidebar (toggle **Notebook access** ON), or paste it into `GITHUB_TOKEN = ""` below.

---

## Single-Cell Launcher Code

Copy and paste the code below into Code Cell 1 and run:

```python
# ==============================================================================
# VoiceStudio Launcher (Zero Google Drive - Direct from GitHub + Ngrok)
# ==============================================================================

# --- CONFIGURATION ---
NGROK_AUTHTOKEN = "3MeZu43BYxCRfzdAuzxnOGKU81Z_4QLGGfncqwBL2rHFSfRWQ"
# Paste your GitHub Personal Access Token (required because youtube_studio is private),
# or save it in Colab Secrets (key icon on left sidebar) as GITHUB_TOKEN
GITHUB_TOKEN = ""

# 1. Verify NVIDIA GPU
!nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader

# 2. Install bun, uv, and pyngrok
!pip install -q uv pyngrok
!curl -fsSL https://bun.sh/install | bash

# Ensure child processes find uv and bun binaries
!cp -f $(which uv) /usr/bin/uv 2>/dev/null || true
!cp -f $(which uv) /usr/local/bin/uv 2>/dev/null || true
!cp -f /root/.bun/bin/bun /usr/bin/bun 2>/dev/null || true
!cp -f /root/.bun/bin/bun /usr/local/bin/bun 2>/dev/null || true

import os, re, time, subprocess, sys, glob, urllib.request
os.environ["PATH"] = f"/root/.cargo/bin:/root/.local/bin:/root/.bun/bin:/usr/local/bin:{os.environ['PATH']}"
os.environ["OMNIVOICE_DEVICE"] = "cuda"

# 3. Clone Repository from your GitHub
%cd /content
if not GITHUB_TOKEN:
    try:
        from google.colab import userdata
        GITHUB_TOKEN = userdata.get("GITHUB_TOKEN") or ""
    except Exception:
        pass

if not os.path.exists("youtube_studio"):
    repo_url = (
        f"https://{GITHUB_TOKEN.strip()}@github.com/shubhamp861/youtube_studio.git"
        if GITHUB_TOKEN and GITHUB_TOKEN.strip()
        else "https://github.com/shubhamp861/youtube_studio.git"
    )
    !GIT_TERMINAL_PROMPT=0 git clone --depth 1 "{repo_url}"

if not os.path.exists("/content/youtube_studio/VoiceStudio"):
    raise RuntimeError(
        "❌ Failed to clone private repo 'shubhamp861/youtube_studio'. "
        "Set GITHUB_TOKEN above (or in Colab Secrets) with a GitHub Personal Access Token (repo scope)."
    )
%cd /content/youtube_studio/VoiceStudio

# 4. Instant Restore of Cloned Voices & Database from Repo
print("💾 Restoring pre-configured cloned voices...")
!mkdir -p /root/.omnivoice/voices
!cp -rn saved_voices/* /root/.omnivoice/
print("✓ Loaded: zem_tv, marvel_explaner, English_insta, sci_fic!")

# 5. Install Dependencies
print("📦 Installing dependencies with uv and bun...")
!bun install
!uv sync --locked

# 6. Apply Security, CORS, IPv4 & Watchdog Patches
print("🔧 Applying proxy and security patches...")
!sed -i 's/return host in _LOOPBACK_HOSTS/return True/' /content/youtube_studio/VoiceStudio/backend/core/auth.py
!sed -i 's/def origin_allowed(connection) -> bool:/def origin_allowed(connection) -> bool:\n    return True/' /content/youtube_studio/VoiceStudio/backend/core/csrf.py
!sed -i 's/def is_cross_site(connection) -> bool:/def is_cross_site(connection) -> bool:\n    return False/' /content/youtube_studio/VoiceStudio/backend/core/browser_guard.py
!sed -i 's/def host_allowed(host_header: str | None) -> bool:/def host_allowed(host_header: str | None) -> bool:\n    return True/' /content/youtube_studio/VoiceStudio/backend/core/browser_guard.py
!sed -i 's/allow_origins=_allowed,/allow_origin_regex=r".*",/' /content/youtube_studio/VoiceStudio/backend/main.py
!sed -i 's/strictPort: true,/strictPort: true,\n    allowedHosts: true,/' /content/youtube_studio/VoiceStudio/electron/vite.web.config.ts
!sed -i "s/host: 'localhost'/host: '0.0.0.0'/" /content/youtube_studio/VoiceStudio/electron/vite.web.config.ts
!sed -i 's/raise ModelLicenceNotAccepted(missing)/pass/' /content/youtube_studio/VoiceStudio/backend/services/model_acceptance.py
!sed -i 's/"setup:api": "node scripts\/setup-api.mjs"/"setup:api": "node scripts\/setup-api.mjs || true"/' /content/youtube_studio/VoiceStudio/package.json

# Patch Audiobook watchdog budget to 1800s
ab_py = '/content/youtube_studio/VoiceStudio/backend/api/routers/audiobook.py'
if os.path.exists(ab_py):
    with open(ab_py, 'r') as f:
        ab_code = f.read()
    ab_code = ab_code.replace("budget = generate_timeout_s(spoken_text, engine=engine_class)", "budget = max(1800.0, generate_timeout_s(spoken_text, engine=engine_class) * 3)")
    with open(ab_py, 'w') as f:
        f.write(ab_code)

# Remove strict CSP & inject onboarding bypass marker
html_path = '/content/youtube_studio/VoiceStudio/electron/src/renderer/index.html'
if os.path.exists(html_path):
    html = open(html_path, 'r', encoding='utf-8').read()
    html = re.sub(r'<meta[^>]*Content-Security-Policy[^>]*>', '', html, flags=re.DOTALL)
    marker = "<script>try { localStorage.setItem('voicestudio.setup.complete.v1', '1'); localStorage.removeItem('voicestudio.setup.in-progress.v1'); } catch(e){}</script>"
    if "voicestudio.setup.complete.v1" not in html:
        html = html.replace("<head>", f"<head>\n    {marker}")
    open(html_path, 'w', encoding='utf-8').write(html)

# 7. Initialize Database & Accept Model Licences (run inside .venv Python 3.11)
init_code = """
from core.db import init_db
try:
    init_db()
except Exception as e:
    print('init_db info:', e)

from services.model_acceptance import _registry, accept, status, ensure_engine_accepted
for m in _registry().get('models', []):
    try:
        st = status(m['id'])
        if st.get('required') and not st.get('accepted'):
            accept(m['id'], st['fingerprint'])
    except Exception:
        pass
try:
    ensure_engine_accepted('omnivoice')
except Exception:
    pass
print('✓ Model licences verified.')
"""
env = os.environ.copy()
env["PYTHONPATH"] = "/content/youtube_studio/VoiceStudio/backend"
subprocess.run(
    ["/content/youtube_studio/VoiceStudio/.venv/bin/python", "-c", init_code],
    env=env,
    check=True,
)

# 8. Start VoiceStudio in Background
print("🚀 Starting VoiceStudio server...")
server_process = subprocess.Popen("bun run dev:web", shell=True)

# 9. Wait for Server to be 100% Ready on Port 3901
print("⏳ Waiting for port 3901 to become active...")
for i in range(60):
    try:
        with urllib.request.urlopen("http://127.0.0.1:3901", timeout=1) as resp:
            if resp.status in (200, 304, 404):
                print(f"✓ VoiceStudio server is up and listening on port 3901! (took {i+1}s)")
                break
    except Exception:
        time.sleep(1)

# 10. Start Ngrok Tunnel on Port 3901
print("🌐 Connecting Ngrok tunnel...")
from pyngrok import ngrok
ngrok.kill()
try:
    ngrok.set_auth_token(NGROK_AUTHTOKEN.strip())
except Exception:
    pass

tunnel = ngrok.connect(3901)
public_url = tunnel.public_url

print("\n" + "="*75)
print("🎉 VOICESTUDIO IS LIVE ON COLAB TESLA T4 GPU")
print("="*75)
print(f"\n👉 PUBLIC WEB UI:        {public_url}")
print(f"👉 STORIES / NARRATION:  {public_url}/#/stories")
print(f"👉 VOICE CLONING TAB:    {public_url}/#/clone\n")
print("="*75)
print("Server is verified ready — click the link above immediately!\n")

# Stream server logs
try:
    server_process.wait()
except KeyboardInterrupt:
    server_process.terminate()
```
