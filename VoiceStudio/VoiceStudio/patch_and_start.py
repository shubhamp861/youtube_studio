import os, re, subprocess, time

print("=== Checking Drive Backup ===")
drive_backup = "/content/drive/MyDrive/VoiceStudioBackup"
has_backup = os.path.exists(f"{drive_backup}/omnivoice")
if has_backup:
    print("Found backup in Drive! Restoring omnivoice database and voice profiles...")
    subprocess.run(f"rsync -av --update {drive_backup}/omnivoice/ /root/.omnivoice/", shell=True)
    if os.path.exists(f"{drive_backup}/huggingface"):
        print("Restoring huggingface model cache...")
        subprocess.run(f"rsync -av --update {drive_backup}/huggingface/ /root/.cache/huggingface/", shell=True)
    print("Restore complete!")
else:
    print("No VoiceStudioBackup found yet at", drive_backup)

print("=== Applying 6 Proxy/Security Patches ===")
subprocess.run("sed -i 's/return host in _LOOPBACK_HOSTS/return True/' /content/VoiceStudio/backend/core/auth.py", shell=True)
subprocess.run("sed -i 's/def origin_allowed(connection) -> bool:/def origin_allowed(connection) -> bool:\\n    return True/' /content/VoiceStudio/backend/core/csrf.py", shell=True)
subprocess.run("sed -i 's/def is_cross_site(connection) -> bool:/def is_cross_site(connection) -> bool:\\n    return False/' /content/VoiceStudio/backend/core/browser_guard.py", shell=True)
subprocess.run("sed -i 's/def host_allowed(host_header: str | None) -> bool:/def host_allowed(host_header: str | None) -> bool:\\n    return True/' /content/VoiceStudio/backend/core/browser_guard.py", shell=True)
subprocess.run("sed -i 's/allow_origins=_allowed,/allow_origin_regex=r\".*\",/' /content/VoiceStudio/backend/main.py", shell=True)
subprocess.run("sed -i 's/strictPort: true,/strictPort: true,\\n    allowedHosts: true,/' /content/VoiceStudio/electron/vite.web.config.ts", shell=True)

# HTML index CSP removal and setup marker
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
print("Patches applied successfully.")

print("=== Starting Cloudflare Tunnel ===")
subprocess.run("pkill cloudflared || true", shell=True)
if os.path.exists("/content/tunnel.log"):
    os.remove("/content/tunnel.log")

subprocess.Popen("cloudflared tunnel --url http://localhost:3901 --logfile /content/tunnel.log", shell=True)

tunnel_url = None
for _ in range(30):
    time.sleep(1)
    if os.path.exists("/content/tunnel.log"):
        with open("/content/tunnel.log", "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
            m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", content)
            if m:
                tunnel_url = m.group(0)
                break

print("TUNNEL_URL:", tunnel_url)

print("=== Starting VoiceStudio Server in Background ===")
os.chdir("/content/VoiceStudio")
subprocess.Popen("nohup /root/.bun/bin/bun run dev:web > /content/voicestudio.log 2>&1 &", shell=True)
print("Server process launched with nohup!")
