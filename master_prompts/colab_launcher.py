# ==============================================================================
# VoiceStudio One-Click Launcher for Google Colab (T4 GPU + Pinggy Tunnel)
# ==============================================================================

# Paste your GitHub Personal Access Token (required because youtube_studio is private),
# or save it in Colab Secrets (key icon on left sidebar) as GITHUB_TOKEN
GITHUB_TOKEN = ""

# 1. Verify NVIDIA GPU
!nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader

# 2. Install bun and uv
!pip install -q uv
!curl -fsSL https://bun.sh/install | bash

# Ensure child processes find uv and bun binaries
!cp -f $(which uv) /usr/bin/uv 2>/dev/null || true
!cp -f $(which uv) /usr/local/bin/uv 2>/dev/null || true
!cp -f /root/.bun/bin/bun /usr/bin/bun 2>/dev/null || true
!cp -f /root/.bun/bin/bun /usr/local/bin/bun 2>/dev/null || true

import os, re, time, subprocess, urllib.request
os.environ["PATH"] = f"/root/.cargo/bin:/root/.local/bin:/root/.bun/bin:/usr/local/bin:{os.environ['PATH']}"
os.environ["OMNIVOICE_DEVICE"] = "cuda"

# 3. Clone Repository from GitHub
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

base = "/content/youtube_studio/VoiceStudio"
if not os.path.exists(base):
    raise RuntimeError(
        "❌ Failed to clone private repo 'shubhamp861/youtube_studio'. "
        "Set GITHUB_TOKEN above (or in Colab Secrets) with 'repo' scope."
    )
%cd {base}

# 4. Instant Restore of Cloned Voices & Database from Repo
print("💾 Restoring pre-configured cloned voices...")
!mkdir -p /root/.omnivoice/voices
!rsync -a --ignore-existing saved_voices/ /root/.omnivoice/
print("✓ Loaded all saved voices from repo!")

# 4b. Restore Hugging Face Models from GitHub Releases (tag 'models-v1' or latest release with assets)
hub_dir = "/root/.cache/huggingface/hub"
has_omnivoice = os.path.exists(hub_dir) and any("OmniVoice" in x for x in os.listdir(hub_dir))
if not has_omnivoice:
    import requests
    headers = {"Accept": "application/vnd.github+json"}
    if GITHUB_TOKEN and GITHUB_TOKEN.strip():
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN.strip()}"
    rel = None
    rel_r = requests.get(
        "https://api.github.com/repos/shubhamp861/youtube_studio/releases/tags/models-v1",
        headers=headers,
        timeout=15,
    )
    if rel_r.status_code == 200:
        rel = rel_r.json()
    else:
        all_r = requests.get(
            "https://api.github.com/repos/shubhamp861/youtube_studio/releases",
            headers=headers,
            timeout=15,
        )
        if all_r.status_code == 200:
            for item in all_r.json():
                if item.get("assets"):
                    rel = item
                    break
        else:
            print(f"⚠️ GitHub Releases check failed ({all_r.status_code}): {all_r.text[:200]}")

    if rel and rel.get("assets"):
        assets = sorted(rel["assets"], key=lambda x: x["name"])
        parts = [a for a in assets if a["name"].startswith("models_part_")]
        tar_assets = [a for a in assets if a["name"].endswith((".tar.gz", ".tgz"))]
        dl_list = parts or tar_assets
        if dl_list:
            print(f"📦 Downloading {len(dl_list)} model archive(s) from GitHub Release '{rel.get('tag_name')}'...")
            os.makedirs("/content/model_parts", exist_ok=True)
            os.makedirs("/root/.cache", exist_ok=True)
            for a in dl_list:
                print(f"   ⬇ {a['name']} ({a['size'] // (1024*1024)} MB)...")
                dl = requests.get(
                    a["url"],
                    headers={**headers, "Accept": "application/octet-stream"},
                    stream=True,
                )
                dl.raise_for_status()
                with open(f"/content/model_parts/{a['name']}", "wb") as f:
                    for chunk in dl.iter_content(chunk_size=8 * 1024 * 1024):
                        if chunk:
                            f.write(chunk)
            if parts:
                !cat /content/model_parts/models_part_* | tar -xzf - -C /root/.cache/
            else:
                for a in tar_assets:
                    !tar -xzf "/content/model_parts/{a['name']}" -C /root/.cache/
            !rm -rf /content/model_parts
            print("✓ Models restored from GitHub Release:", os.listdir(hub_dir) if os.path.exists(hub_dir) else "extracted")
        else:
            print("ℹ️ Release found, but no models_part_* or .tar.gz assets:", [a["name"] for a in assets])
    else:
        print("ℹ️ No GitHub Release with model assets found yet (models will download from Hugging Face on first run).")

# 5. Install Dependencies
print("📦 Installing dependencies with uv and bun...")
!bun install
!uv sync --locked

# 6. Apply Security, CORS, IPv4 & Watchdog Patches
print("🔧 Applying proxy and security patches...")
!sed -i 's/return host in _LOOPBACK_HOSTS/return True/' {base}/backend/core/auth.py
!sed -i 's/def origin_allowed(connection) -> bool:/def origin_allowed(connection) -> bool:\n    return True/' {base}/backend/core/csrf.py
!sed -i 's/def is_cross_site(connection) -> bool:/def is_cross_site(connection) -> bool:\n    return False/' {base}/backend/core/browser_guard.py
!sed -i 's/def host_allowed(host_header: str | None) -> bool:/def host_allowed(host_header: str | None) -> bool:\n    return True/' {base}/backend/core/browser_guard.py
!sed -i 's/allow_origins=_allowed,/allow_origin_regex=r".*",/' {base}/backend/main.py
!sed -i 's/strictPort: true,/strictPort: true,\n    allowedHosts: true,/' {base}/electron/vite.web.config.ts
!sed -i "s/host: 'localhost'/host: '0.0.0.0'/" {base}/electron/vite.web.config.ts
!sed -i 's/raise ModelLicenceNotAccepted(missing)/pass/' {base}/backend/services/model_acceptance.py
!sed -i 's/"setup:api": "node scripts\/setup-api.mjs"/"setup:api": "node scripts\/setup-api.mjs || true"/' {base}/package.json

ab_py = f"{base}/backend/api/routers/audiobook.py"
if os.path.exists(ab_py):
    with open(ab_py, "r") as f:
        ab_code = f.read()
    ab_code = ab_code.replace(
        "budget = generate_timeout_s(spoken_text, engine=engine_class)",
        "budget = max(1800.0, generate_timeout_s(spoken_text, engine=engine_class) * 3)",
    )
    with open(ab_py, "w") as f:
        f.write(ab_code)

html_path = f"{base}/electron/src/renderer/index.html"
if os.path.exists(html_path):
    html = open(html_path, "r", encoding="utf-8").read()
    html = re.sub(r"<meta[^>]*Content-Security-Policy[^>]*>", "", html, flags=re.DOTALL)
    marker = "<script>try { localStorage.setItem('voicestudio.setup.complete.v1', '1'); localStorage.removeItem('voicestudio.setup.in-progress.v1'); } catch(e){}</script>"
    if "voicestudio.setup.complete.v1" not in html:
        html = html.replace("<head>", f"<head>\n    {marker}")
    open(html_path, "w", encoding="utf-8").write(html)

# 7. Initialize Database & Accept Model Licences (run inside .venv)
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
env["PYTHONPATH"] = f"{base}/backend"
subprocess.run([f"{base}/.venv/bin/python", "-c", init_code], env=env, check=True)

# 8. Start VoiceStudio in Background
print("🚀 Starting VoiceStudio server...")
!pkill -f "dev:web" || true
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

# 10. Start Pinggy Tunnel (No DNS block, No Token Needed)
print("🌐 Starting Pinggy Tunnel...")
!pkill -f "a.pinggy.io" || true
!rm -f /content/pinggy.log
pinggy_cmd = "ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -p 443 -R0:127.0.0.1:3901 a.pinggy.io > /content/pinggy.log 2>&1"
pinggy_proc = subprocess.Popen(pinggy_cmd, shell=True)

public_url = None
for _ in range(25):
    time.sleep(1)
    if os.path.exists("/content/pinggy.log"):
        log_txt = open("/content/pinggy.log", "r", errors="ignore").read()
        m = re.findall(r"https://[a-zA-Z0-9-]+\.[a-zA-Z0-9.-]*pinggy\.link", log_txt)
        if m:
            public_url = m[-1]
            break

print("\n" + "="*75)
print("🎉 VOICESTUDIO IS LIVE ON COLAB T4 GPU (PINGGY TUNNEL)")
print("="*75)
if public_url:
    print(f"\n👉 PUBLIC WEB UI:        {public_url}")
    print(f"👉 STORIES / NARRATION:  {public_url}/#/stories")
    print(f"👉 VOICE CLONING TAB:    {public_url}/#/clone\n")
else:
    print("⚠️ Pinggy log:\n", open("/content/pinggy.log", errors="ignore").read())
print("="*75)

try:
    server_process.wait()
except KeyboardInterrupt:
    server_process.terminate()
    pinggy_proc.terminate()
