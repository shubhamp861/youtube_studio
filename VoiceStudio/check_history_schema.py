import sqlite3

conn = sqlite3.connect("/root/.omnivoice/omnivoice.db")
cur = conn.cursor()
cur.execute("PRAGMA table_info(generation_history)")
cols = [c[1] for c in cur.fetchall()]
print("Columns:", cols)

cur.execute("SELECT * FROM generation_history ORDER BY rowid DESC LIMIT 3")
for r in cur.fetchall():
    print(r)
