import sqlite3, json

conn = sqlite3.connect("/root/.omnivoice/omnivoice.db")
cur = conn.cursor()

print("=== JOBS TABLE ===")
cur.execute("SELECT id, type, status, output_path, meta, created_at FROM jobs ORDER BY rowid DESC LIMIT 5")
for r in cur.fetchall():
    meta = json.loads(r[4]) if r[4] else {}
    print(f"Job: {r[0]} | Type: {r[1]} | Status: {r[2]} | Output: {r[3]}")
    print(f"Meta summary: lines={meta.get('lines')}, words={meta.get('words')}, duration={meta.get('duration_s')}")
    if "tracks" in meta:
        print(f"Tracks count: {len(meta['tracks'])}")
        for t in meta["tracks"][:3]:
            print("  Track text:", t.get("text", "")[:80])
    elif "chapter_titles" in meta:
        print("Chapters:", meta.get("chapter_titles"))

print("\n=== STUDIO PROJECTS ===")
cur.execute("SELECT id, name, updated_at FROM studio_projects ORDER BY rowid DESC LIMIT 3")
for r in cur.fetchall():
    print(r)
