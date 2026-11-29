import os, sqlite3, subprocess, shutil

db_path = "/root/.omnivoice/omnivoice.db"
conn = sqlite3.connect(db_path)
cur = conn.cursor()

# Get all tables
cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
tables = [r[0] for r in cur.fetchall()]
print("Database tables:", tables)

# Check voices
cur.execute("SELECT id, name FROM voice_profiles")
voices = cur.fetchall()
print("Preserving voices:", voices)

# Clear non-voice tables if they exist
for t in ["audio_records", "generation_history", "dub_jobs", "batch_jobs", "library_items", "audiobooks"]:
    if t in tables:
        try:
            cur.execute(f"DELETE FROM {t}")
            print(f"Cleared table: {t}")
        except Exception as e:
            print(f"Error clearing {t}: {e}")

conn.commit()
conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
conn.close()

# Clear output folders on Colab
for folder in ["/root/.omnivoice/outputs", "/root/.omnivoice/preview", "/content/outputs_ready"]:
    if os.path.exists(folder):
        for f in os.listdir(folder):
            fp = os.path.join(folder, f)
            try:
                if os.path.isdir(fp):
                    shutil.rmtree(fp)
                else:
                    os.remove(fp)
            except Exception as e:
                pass
        print(f"Cleared folder: {folder}")

# Clean Drive backup outputs folder too
drive_outputs = "/content/drive/MyDrive/VoiceStudioBackup/outputs"
if os.path.exists(drive_outputs):
    for f in os.listdir(drive_outputs):
        fp = os.path.join(drive_outputs, f)
        try:
            if os.path.isdir(fp):
                shutil.rmtree(fp)
            else:
                os.remove(fp)
        except Exception as e:
            pass
    print(f"Cleared Drive outputs folder: {drive_outputs}")

print("CLEANUP_COMPLETE")
