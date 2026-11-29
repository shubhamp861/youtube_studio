import os, sqlite3, subprocess

print("=== 1. DRIVE STATUS ===")
drive_mounted = os.path.exists("/content/drive/MyDrive")
print("Drive mounted:", drive_mounted)
backup_dir = "/content/drive/MyDrive/VoiceStudioBackup"
if drive_mounted:
    print("Backup exists:", os.path.exists(backup_dir))
    if os.path.exists(backup_dir):
        print("Backup contents:", os.listdir(backup_dir))

print("\n=== 2. LOCAL CACHE RESTORE STATUS ===")
omni_dir = "/root/.omnivoice"
db_path = f"{omni_dir}/omnivoice.db"
print("Omnivoice dir exists:", os.path.exists(omni_dir))
print("Database file exists:", os.path.exists(db_path))

voices_found = []
if os.path.exists(db_path):
    try:
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
        tables = [t[0] for t in cur.fetchall()]
        print("DB Tables:", tables)
        for tbl in ["voices", "voice_profiles", "cloned_voices"]:
            if tbl in tables:
                cur.execute(f"SELECT * FROM {tbl}")
                rows = cur.fetchall()
                print(f"Table '{tbl}' rows ({len(rows)}):", rows[:5])
                voices_found.append(tbl)
        conn.close()
    except Exception as e:
        print("DB Read Error:", e)

hf_hub = "/root/.cache/huggingface/hub"
print("HF Hub exists:", os.path.exists(hf_hub))
if os.path.exists(hf_hub):
    models = os.listdir(hf_hub)
    print("HF Models count:", len(models))
    print("HF Models:", models)

print("\n=== 3. BACKEND & FRONTEND HEALTH ===")
p_be = subprocess.run("curl -s http://localhost:3900/health", shell=True, capture_output=True, text=True)
print("Backend health:", p_be.stdout.strip())

p_fe = subprocess.run("curl -s -I http://localhost:3901/ | head -n 3", shell=True, capture_output=True, text=True)
print("Frontend health:\n", p_fe.stdout.strip())

print("\n=== 4. CLOUDFLARE TUNNEL ===")
p_ps = subprocess.run("ps aux | grep cloudflared | grep -v grep", shell=True, capture_output=True, text=True)
print("Cloudflared process:", p_ps.stdout.strip())
if os.path.exists("/content/tunnel.log"):
    import re
    txt = open("/content/tunnel.log", "r", encoding="utf-8", errors="ignore").read()
    m = re.findall(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", txt)
    print("Tunnel URL:", m[-1] if m else "None found")
