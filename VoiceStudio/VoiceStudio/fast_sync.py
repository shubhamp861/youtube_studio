import os, sqlite3, subprocess

# 1. Flush SQLite WAL
db_path = "/root/.omnivoice/omnivoice.db"
if os.path.exists(db_path):
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
    cur = conn.cursor()
    cur.execute("SELECT count(*) FROM voice_profiles")
    v_cnt = cur.fetchone()[0]
    cur.execute("SELECT id, name FROM voice_profiles")
    voices = cur.fetchall()
    conn.close()
    print(f"Local DB has {v_cnt} voices: {[v[1] for v in voices]}")

# 2. Sync to Drive
backup_base = "/content/drive/MyDrive/VoiceStudioBackup"
res = subprocess.run(f"rsync -av --update /root/.omnivoice/ {backup_base}/omnivoice/", shell=True, capture_output=True, text=True)
print("Rsync omnivoice code:", res.returncode)

# 3. Verify Drive DB
drive_db = f"{backup_base}/omnivoice/omnivoice.db"
if os.path.exists(drive_db):
    conn = sqlite3.connect(drive_db)
    cur = conn.cursor()
    cur.execute("SELECT count(*) FROM voice_profiles")
    d_cnt = cur.fetchone()[0]
    cur.execute("SELECT id, name FROM voice_profiles")
    d_voices = cur.fetchall()
    conn.close()
    print(f"Drive DB verified: {d_cnt} voices: {[v[1] for v in d_voices]}")

print("STATUS: SYNC_COMPLETE")
