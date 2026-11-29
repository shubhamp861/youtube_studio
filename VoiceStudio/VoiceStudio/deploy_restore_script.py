import os, subprocess, time

script = '''import os, subprocess, time

drive_backup = "/content/drive/MyDrive/VoiceStudioBackup"
if not os.path.exists("/content/drive/MyDrive"):
    print("STATUS: DRIVE_NOT_MOUNTED. Run drive.mount('/content/drive') in Colab notebook.")
    exit(1)

if not os.path.exists(drive_backup):
    print("STATUS: NO_BACKUP_FOUND on Google Drive.")
    exit(2)

print("Restoring database & voices (~2s)...")
subprocess.run(f"rsync -av {drive_backup}/omnivoice/ /root/.omnivoice/", shell=True, check=True)

print("Restoring 5.5 GB model weights (~50s)...")
subprocess.run(f"rsync -av {drive_backup}/huggingface/ /root/.cache/huggingface/", shell=True, check=True)

# Inject onboarding bypass marker
html_path = '/content/VoiceStudio/electron/src/renderer/index.html'
if os.path.exists(html_path):
    with open(html_path, 'r', encoding='utf-8') as f:
        html = f.read()
    marker = "<script>try { localStorage.setItem('voicestudio.setup.complete.v1', '1'); localStorage.removeItem('voicestudio.setup.in-progress.v1'); } catch(e){}</script>"
    if "voicestudio.setup.complete.v1" not in html:
        html = html.replace("<head>", f"<head>\\n    {marker}")
        with open(html_path, 'w', encoding='utf-8') as f:
            f.write(html)
        print("Injected onboarding bypass marker into index.html")

# Restart backend to pick up restored omnivoice.db
print("Restarting dev-backend to load restored database...")
subprocess.run("pkill -f 'dev-backend.mjs' || true", shell=True)
subprocess.run("pkill -f 'uvicorn' || true", shell=True)
time.sleep(2)

print("SUCCESS: Database and models fully restored!")
'''

with open("/content/restore_from_drive.py", "w", encoding="utf-8") as f:
    f.write(script)
print("Saved /content/restore_from_drive.py on VM")
