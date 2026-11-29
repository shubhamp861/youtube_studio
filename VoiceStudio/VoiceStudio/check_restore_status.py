import os, sqlite3, subprocess

print("=== 1. Checking /root/.omnivoice ===")
db_path = "/root/.omnivoice/omnivoice.db"
if os.path.exists(db_path):
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cur.execute("SELECT id, name, ref_audio_path FROM voice_profiles")
    rows = cur.fetchall()
    conn.close()
    print(f"Database contains {len(rows)} voices:")
    for r in rows:
        audio_exists = os.path.exists(f"/root/.omnivoice/{r[2]}") if r[2] else False
        print(f"  - {r[1]} (ID: {r[0]}, Audio: {r[2]} [Exists: {audio_exists}])")
else:
    print("Database not found!")

print("=== 2. Checking /root/.cache/huggingface ===")
hf_path = "/root/.cache/huggingface"
if os.path.exists(hf_path):
    res = subprocess.run(f"du -sh {hf_path}", shell=True, capture_output=True, text=True)
    print("HF Cache Size:", res.stdout.strip())
else:
    print("HF cache path not created yet.")

# If rsync is still running in background, check:
res = subprocess.run("pgrep -a rsync", shell=True, capture_output=True, text=True)
print("Active rsync processes:", res.stdout.strip() if res.stdout else "None")
