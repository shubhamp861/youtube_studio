import subprocess
import os
import re
import time

print("=== 1. INSTALL TOOLS (uv, bun, cloudflared) ===")
subprocess.run("curl -LsSf https://astral.sh/uv/install.sh | sh", shell=True)
subprocess.run("curl -fsSL https://bun.sh/install | bash", shell=True)
subprocess.run("wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb && dpkg -i cloudflared-linux-amd64.deb > /dev/null 2>&1", shell=True)

os.environ["PATH"] = f"/root/.cargo/bin:/root/.bun/bin:{os.environ['PATH']}"
os.environ["OMNIVOICE_DEVICE"] = "cuda"

print("\n=== 2. CLONE REPO ===")
if not os.path.exists("/content/VoiceStudio"):
    subprocess.run("git clone --depth 1 https://github.com/debpalash/VoiceStudio.git /content/VoiceStudio", shell=True, check=True)
else:
    print("Already cloned.")

print("\n=== 3. INSTALL DEPENDENCIES ===")
subprocess.run("cd /content/VoiceStudio && bun install && uv sync --locked", shell=True, check=True)

print("\n=== 4. APPLY 6 CLOUDFLARE PATCHES ===")
subprocess.run("sed -i 's/return host in _LOOPBACK_HOSTS/return True/' /content/VoiceStudio/backend/core/auth.py", shell=True)
subprocess.run("sed -i 's/def origin_allowed(connection) -> bool:/def origin_allowed(connection) -> bool:\\n    return True/' /content/VoiceStudio/backend/core/csrf.py", shell=True)
subprocess.run("sed -i 's/def is_cross_site(connection) -> bool:/def is_cross_site(connection) -> bool:\\n    return False/' /content/VoiceStudio/backend/core/browser_guard.py", shell=True)
subprocess.run("sed -i 's/def host_allowed(host_header: str | None) -> bool:/def host_allowed(host_header: str | None) -> bool:\\n    return True/' /content/VoiceStudio/backend/core/browser_guard.py", shell=True)
subprocess.run("sed -i 's/allow_origins=_allowed,/allow_origin_regex=r\".*\",/' /content/VoiceStudio/backend/main.py", shell=True)
subprocess.run("sed -i 's/strictPort: true,/strictPort: true,\\n    allowedHosts: true,/' /content/VoiceStudio/electron/vite.web.config.ts", shell=True)

html_path = '/content/VoiceStudio/electron/src/renderer/index.html'
if os.path.exists(html_path):
    html = open(html_path, 'r', encoding='utf-8').read()
    html = re.sub(r'<meta[^>]*Content-Security-Policy[^>]*>', '', html, flags=re.DOTALL)
    marker = "<script>try { localStorage.setItem('voicestudio.setup.complete.v1', '1'); localStorage.removeItem('voicestudio.setup.in-progress.v1'); } catch(e){}</script>"
    if "voicestudio.setup.complete.v1" not in html:
        html = html.replace("<head>", f"<head>\n    {marker}")
    open(html_path, 'w', encoding='utf-8').write(html)

print("\n=== 5. CHECK GOOGLE DRIVE MOUNT ===")
drive_backup = "/content/drive/MyDrive/VoiceStudioBackup"
if os.path.exists(drive_backup):
    print("Found Google Drive backup! Restoring database & models...")
    subprocess.run(f"rsync -av {drive_backup}/omnivoice/ /root/.omnivoice/", shell=True)
    subprocess.run(f"rsync -av {drive_backup}/huggingface/ /root/.cache/huggingface/", shell=True)
    print("Restore complete.")
else:
    print("Google Drive not mounted at /content/drive yet.")

print("\n=== SETUP FINISHED ===")
