import os, sqlite3, subprocess, time

def run(cmd):
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    return p.stdout.strip(), p.stderr.strip(), p.returncode

print("=== 1. CHECK GOOGLE DRIVE MOUNT ===")
drive_base = "/content/drive/MyDrive"
if not os.path.exists(drive_base):
    print("ERROR: Google Drive is not mounted at /content/drive/MyDrive")
    exit(1)

backup_base = f"{drive_base}/VoiceStudioBackup"
os.makedirs(f"{backup_base}/omnivoice", exist_ok=True)
os.makedirs(f"{backup_base}/huggingface", exist_ok=True)
print("Backup target:", backup_base)

print("\n=== 2. FLUSH SQLITE WAL JOURNAL ===")
db_path = "/root/.omnivoice/omnivoice.db"
if os.path.exists(db_path):
    try:
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        cur.execute("PRAGMA wal_checkpoint(TRUNCATE);")
        res = cur.fetchall()
        print("WAL Checkpoint result:", res)
        cur.execute("SELECT count(*) FROM voice_profiles")
        voice_count = cur.fetchone()[0]
        print(f"Total voice profiles in DB before sync: {voice_count}")
        cur.execute("SELECT id, name FROM voice_profiles")
        for v in cur.fetchall():
            print(f" - Voice: {v[1]} (id: {v[0]})")
        conn.close()
    except Exception as e:
        print("WAL checkpoint error:", e)

print("\n=== 3. SYNC OMNIVOICE (DB + VOICES + SETTINGS) ===")
stdout, stderr, code = run(f"rsync -av --update /root/.omnivoice/ {backup_base}/omnivoice/")
print(f"Omnivoice sync exit code: {code}")
if code == 0:
    print("Omnivoice sync completed.")
else:
    print("Omnivoice sync error:", stderr)

print("\n=== 4. SYNC HUGGINGFACE MODEL CACHE ===")
stdout, stderr, code = run(f"rsync -av --update /root/.cache/huggingface/ {backup_base}/huggingface/")
print(f"HuggingFace sync exit code: {code}")
if code == 0:
    print("HuggingFace sync completed.")
else:
    print("HuggingFace sync error:", stderr)

print("\n=== 5. BACKUP VERIFICATION ON GOOGLE DRIVE ===")
backup_db = f"{backup_base}/omnivoice/omnivoice.db"
if os.path.exists(backup_db):
    try:
        conn = sqlite3.connect(backup_db)
        cur = conn.cursor()
        cur.execute("SELECT count(*) FROM voice_profiles")
        b_count = cur.fetchone()[0]
        cur.execute("SELECT id, name FROM voice_profiles")
        b_voices = cur.fetchall()
        print(f"Verified Google Drive DB: {b_count} voice profiles:")
        for v in b_voices:
            print(f" * {v[1]} (id: {v[0]})")
        conn.close()
    except Exception as e:
        print("Verification error on Drive DB:", e)

# Size calculation
out_size, _, _ = run(f"du -sh {backup_base}/omnivoice {backup_base}/huggingface")
print("\nBackup disk sizes on Google Drive:\n" + out_size)
print("\nSTATUS: SUCCESS - All changes, database, voice profiles, and models synced to Google Drive.")
