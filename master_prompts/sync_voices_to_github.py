# ==============================================================================
# Sync VoiceStudio Database & Cloned Voices from Colab/Kaggle -> GitHub
# ==============================================================================
import os, sqlite3, shutil

# 1. Get GitHub token (from Colab Secrets, Kaggle Secrets, or paste below)
GITHUB_TOKEN = ""
if not GITHUB_TOKEN:
    try:
        from google.colab import userdata
        GITHUB_TOKEN = userdata.get("GITHUB_TOKEN") or ""
    except Exception:
        pass
if not GITHUB_TOKEN:
    try:
        from kaggle_secrets import UserSecretsClient
        GITHUB_TOKEN = UserSecretsClient().get_secret("GITHUB_TOKEN") or ""
    except Exception:
        pass

if not GITHUB_TOKEN.strip():
    raise RuntimeError("❌ Set GITHUB_TOKEN above or in Colab/Kaggle Secrets (needs 'repo' scope).")

# 2. Locate cloned repo (Colab or Kaggle)
repo_dir = (
    "/content/youtube_studio"
    if os.path.exists("/content/youtube_studio")
    else "/kaggle/working/youtube_studio"
)
saved_dir = f"{repo_dir}/VoiceStudio/saved_voices"
os.makedirs(f"{saved_dir}/voices", exist_ok=True)

# 3. Flush SQLite WAL so all new voices/changes are written into omnivoice.db
db_src = "/root/.omnivoice/omnivoice.db"
if os.path.exists(db_src):
    conn = sqlite3.connect(db_src)
    conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
    conn.close()
    shutil.copy2(db_src, f"{saved_dir}/omnivoice.db")
    print("✓ Flushed and copied omnivoice.db")

# 4. Copy all voice audio files
!cp -f /root/.omnivoice/voices/* "{saved_dir}/voices/"
print("✓ Voices in saved_voices:", sorted(os.listdir(f"{saved_dir}/voices")))

# 5. Commit, rebase (autostash security patches), and push to GitHub
%cd {repo_dir}
!git config user.name "shubhamp861"
!git config user.email "shubhamp861@users.noreply.github.com"
!git remote set-url origin "https://{GITHUB_TOKEN.strip()}@github.com/shubhamp861/youtube_studio.git"

!git add -f VoiceStudio/saved_voices/omnivoice.db VoiceStudio/saved_voices/voices/
!git commit -m "feat: sync database and cloned voices from cloud session" || echo "No new changes to commit."
!git pull --rebase --autostash origin main
!git push origin main
print("✅ Database synced to GitHub!")
