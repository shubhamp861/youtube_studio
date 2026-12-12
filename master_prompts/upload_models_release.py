# ==============================================================================
# ONE-TIME SCRIPT: Pack & Upload /root/.cache/huggingface -> GitHub Release
# Run this in Colab AFTER VoiceStudio has downloaded the models once.
# ==============================================================================
import os, glob, subprocess, requests

GITHUB_TOKEN = ""
if not GITHUB_TOKEN:
    try:
        from google.colab import userdata
        GITHUB_TOKEN = userdata.get("GITHUB_TOKEN") or ""
    except Exception:
        pass
if not GITHUB_TOKEN.strip():
    raise RuntimeError("❌ Set GITHUB_TOKEN above or in Colab Secrets (needs 'repo' scope).")

REPO = "shubhamp861/youtube_studio"
TAG = "models-v1"
HEADERS = {
    "Authorization": f"Bearer {GITHUB_TOKEN.strip()}",
    "Accept": "application/vnd.github+json",
}

cache_dir = "/root/.cache/huggingface"
if not os.path.exists(f"{cache_dir}/hub") or not os.listdir(f"{cache_dir}/hub"):
    raise RuntimeError("❌ /root/.cache/huggingface/hub is empty. Generate 1 clip first so models download.")

# 1. Pack & split into 1.8 GB parts (under GitHub's 2 GB limit)
os.makedirs("/content/model_parts", exist_ok=True)
!rm -f /content/model_parts/models_part_*
print("📦 Compressing /root/.cache/huggingface (takes ~1-2 min)...")
subprocess.run(
    "tar -cf - -C /root/.cache huggingface | gzip -1 | split -b 1800M - /content/model_parts/models_part_",
    shell=True,
    check=True,
)
parts = sorted(glob.glob("/content/model_parts/models_part_*"))
print(f"✓ Created {len(parts)} part(s):", [f"{os.path.basename(p)} ({os.path.getsize(p)//1024//1024} MB)" for p in parts])

# 2. Get or create release 'models-v1'
r = requests.get(f"https://api.github.com/repos/{REPO}/releases/tags/{TAG}", headers=HEADERS)
if r.status_code == 404:
    r = requests.post(
        f"https://api.github.com/repos/{REPO}/releases",
        headers=HEADERS,
        json={"tag_name": TAG, "name": "VoiceStudio Model Cache v1", "body": "Pre-downloaded Hugging Face model weights"},
    )
r.raise_for_status()
rel = r.json()
upload_base = rel["upload_url"].split("{")[0]

# Delete old assets with same names if re-uploading
existing = {a["name"]: a["id"] for a in rel.get("assets", [])}
for p in parts:
    name = os.path.basename(p)
    if name in existing:
        requests.delete(f"https://api.github.com/repos/{REPO}/releases/assets/{existing[name]}", headers=HEADERS)

# 3. Upload each part
for p in parts:
    name = os.path.basename(p)
    print(f"📤 Uploading {name}...")
    with open(p, "rb") as f:
        up = requests.post(
            f"{upload_base}?name={name}",
            headers={**HEADERS, "Content-Type": "application/octet-stream"},
            data=f,
        )
    up.raise_for_status()
    print(f"✓ Uploaded {name}")

!rm -rf /content/model_parts
print(f"✅ All model parts uploaded to GitHub Release '{TAG}'!")
