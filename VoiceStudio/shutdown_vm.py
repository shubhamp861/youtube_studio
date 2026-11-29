import os, sqlite3, subprocess

print("=== 1. SYNC TO GOOGLE DRIVE ===")
backup_base = "/content/drive/MyDrive/VoiceStudioBackup"
db_path = "/root/.omnivoice/omnivoice.db"

if os.path.exists(db_path):
    try:
        conn = sqlite3.connect(db_path)
        conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
        cur = conn.cursor()
        cur.execute("SELECT count(*) FROM voice_profiles")
        cnt = cur.fetchone()[0]
        cur.execute("SELECT id, name FROM voice_profiles")
        voices = cur.fetchall()
        print(f"Flushed DB: {cnt} voices: {[v[1] for v in voices]}")
        conn.close()
    except Exception as e:
        print("DB Checkpoint error:", e)

if os.path.exists("/content/drive/MyDrive"):
    subprocess.run(f"rsync -av --update /root/.omnivoice/ {backup_base}/omnivoice/", shell=True)
    subprocess.run(f"rsync -av --update /root/.cache/huggingface/ {backup_base}/huggingface/", shell=True)
    print("Google Drive backup updated successfully.")
else:
    print("Drive not mounted, skipping rsync.")

print("\n=== 2. TERMINATE SERVER PROCESSES ===")
try:
    from pyngrok import ngrok
    ngrok.kill()
    print("Ngrok tunnels killed.")
except Exception:
    pass

subprocess.run("pkill -9 cloudflared || true", shell=True)
subprocess.run("pkill -9 -f 'dev-backend.mjs' || true", shell=True)
subprocess.run("pkill -9 -f 'uvicorn' || true", shell=True)
subprocess.run("pkill -9 -f 'vite' || true", shell=True)
subprocess.run("pkill -9 -f 'bun' || true", shell=True)
print("VoiceStudio processes terminated.")

print("\n=== 3. DISCONNECT & UNASSIGN COLAB RUNTIME ===")
try:
    from google.colab import runtime
    print("Unassigning Colab runtime to save compute credits...")
    runtime.unassign()
    print("Runtime unassigned!")
except Exception as e:
    print("Runtime unassign note:", e)
