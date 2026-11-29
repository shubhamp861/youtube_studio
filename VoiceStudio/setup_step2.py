import subprocess, sys, os, re

def run_cmd(cmd):
    print(f"\n>>> Running: {cmd}", flush=True)
    p = subprocess.Popen(cmd, shell=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for line in p.stdout:
        print(line, end='', flush=True)
    p.wait()
    return p.returncode

os.environ["PATH"] = f"/root/.cargo/bin:/root/.bun/bin:/usr/local/bin:{os.environ['PATH']}"
os.environ["OMNIVOICE_DEVICE"] = "cuda"

if not os.path.exists("/content/VoiceStudio"):
    run_cmd("git clone --depth 1 https://github.com/debpalash/VoiceStudio.git /content/VoiceStudio")

print("\nInstalling JS dependencies...", flush=True)
run_cmd("cd /content/VoiceStudio && bun install")

print("\nInstalling Python dependencies...", flush=True)
run_cmd("cd /content/VoiceStudio && uv sync --locked")

print("\nApplying Cloudflare patches...", flush=True)
run_cmd("sed -i 's/return host in _LOOPBACK_HOSTS/return True/' /content/VoiceStudio/backend/core/auth.py")
run_cmd("sed -i 's/def origin_allowed(connection) -> bool:/def origin_allowed(connection) -> bool:\\n    return True/' /content/VoiceStudio/backend/core/csrf.py")
run_cmd("sed -i 's/def is_cross_site(connection) -> bool:/def is_cross_site(connection) -> bool:\\n    return False/' /content/VoiceStudio/backend/core/browser_guard.py")
run_cmd("sed -i 's/def host_allowed(host_header: str | None) -> bool:/def host_allowed(host_header: str | None) -> bool:\\n    return True/' /content/VoiceStudio/backend/core/browser_guard.py")
run_cmd("sed -i 's/allow_origins=_allowed,/allow_origin_regex=r\".*\",/' /content/VoiceStudio/backend/main.py")
run_cmd("sed -i 's/strictPort: true,/strictPort: true,\\n    allowedHosts: true,/' /content/VoiceStudio/electron/vite.web.config.ts")

html_path = '/content/VoiceStudio/electron/src/renderer/index.html'
if os.path.exists(html_path):
    html = open(html_path, 'r', encoding='utf-8').read()
    html = re.sub(r'<meta[^>]*Content-Security-Policy[^>]*>', '', html, flags=re.DOTALL)
    marker = "<script>try { localStorage.setItem('voicestudio.setup.complete.v1', '1'); localStorage.removeItem('voicestudio.setup.in-progress.v1'); } catch(e){}</script>"
    if "voicestudio.setup.complete.v1" not in html:
        html = html.replace("<head>", f"<head>\n    {marker}")
    open(html_path, 'w', encoding='utf-8').write(html)
    print("Injected setup complete marker and stripped CSP.")

print("\nStep 2 completed successfully!", flush=True)
