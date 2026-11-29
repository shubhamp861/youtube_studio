import os, subprocess, time, urllib.request, json

print("=== 1. Restoring Omnivoice DB & Audio Profiles ===")
backup_base = "/content/drive/MyDrive/VoiceStudioBackup"
res1 = subprocess.run(f"rsync -av --update {backup_base}/omnivoice/ /root/.omnivoice/", shell=True, capture_output=True, text=True)
print("Omnivoice rsync returncode:", res1.returncode)

print("=== 2. Restoring HuggingFace Model Weights (5.5 GB) ===")
res2 = subprocess.run(f"rsync -av --update {backup_base}/huggingface/ /root/.cache/huggingface/", shell=True, capture_output=True, text=True)
print("Huggingface rsync returncode:", res2.returncode)

print("=== 3. Verifying Local Omnivoice DB ===")
import sqlite3
db_path = "/root/.omnivoice/omnivoice.db"
conn = sqlite3.connect(db_path)
cur = conn.cursor()
cur.execute("SELECT id, name, ref_audio_path FROM voice_profiles")
rows = cur.fetchall()
conn.close()
print(f"Restored {len(rows)} custom voice profiles:")
for r in rows:
    print(f"  - {r[1]} (ID: {r[0]}, Audio: {r[2]})")

print("=== 4. Reloading VoiceStudio Server ===")
# Kill previous bun/python process cleanly and restart
subprocess.run("pkill -f 'bun.*dev' || true", shell=True)
subprocess.run("pkill -f 'uvicorn.*main:app' || true", shell=True)
time.sleep(2)

os.chdir("/content/VoiceStudio")
subprocess.Popen("nohup /root/.bun/bin/bun run dev:web > /content/voicestudio.log 2>&1 &", shell=True)
print("Server relaunched!")

# Wait up to 15s for server to answer /profiles
time.sleep(5)
for _ in range(15):
    try:
        with urllib.request.urlopen("http://localhost:3900/profiles") as resp:
            profiles = json.loads(resp.read().decode())
            print(f"Backend API confirms {len(profiles)} profiles active:")
            for p in profiles:
                print(f"  * {p.get('name')} ({p.get('id')})")
            break
    except Exception as e:
        time.sleep(1)

print("RESTORE_AND_RELOAD_COMPLETE")
