import sqlite3, os

conn = sqlite3.connect("/root/.omnivoice/omnivoice.db")
cur = conn.cursor()
cur.execute("SELECT id, text, audio_path, duration, created_at FROM generation_history ORDER BY created_at DESC LIMIT 5")
rows = cur.fetchall()
print("Recent generations in history:")
for r in rows:
    print(r)
