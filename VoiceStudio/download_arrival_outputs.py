import urllib.request, os, time, sys

tunnel = "https://recommends-money-trends-traveler.trycloudflare.com"
out_dir = "___project/arrival/output"
os.makedirs(out_dir, exist_ok=True)

files = [
    "arrival_film_story_zem_tv.mp3",
    "arrival_film_story_marvel_explaner.mp3",
    "arrival_film_story_English_insta.mp3",
    "arrival_film_story_sci_fic.mp3"
]

for filename in files:
    dst_path = os.path.join(out_dir, filename)
    url = f"{tunnel}/api/audio/{filename}"

    # Check if remote exists
    req_head = urllib.request.Request(url, headers={"User-Agent": "VoiceStudioSync/1.0"}, method="HEAD")
    try:
        with urllib.request.urlopen(req_head, timeout=10) as r:
            remote_sz = int(r.headers.get("content-length", 0))
    except Exception as e:
        print(f"⏳ {filename} not ready on server yet ({e})")
        continue

    if os.path.exists(dst_path) and os.path.getsize(dst_path) == remote_sz:
        print(f"✓ Already downloaded: {filename} ({remote_sz/1024/1024:.2f} MB)")
        continue

    print(f"\n⬇️ Downloading {filename} ({remote_sz/1024/1024:.2f} MB)...", flush=True)
    tmp_path = dst_path + ".tmp"
    req = urllib.request.Request(url, headers={"User-Agent": "VoiceStudioSync/1.0"})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=180) as resp, open(tmp_path, "wb") as f:
            downloaded = 0
            last_print = 0
            while True:
                chunk = resp.read(128 * 1024)
                if not chunk:
                    break
                f.write(chunk)
                downloaded += len(chunk)
                if downloaded - last_print > 1024 * 1024 or downloaded == remote_sz:
                    elapsed = time.time() - t0
                    speed = (downloaded / 1024 / elapsed) if elapsed > 0 else 0
                    pct = (downloaded / remote_sz) * 100 if remote_sz > 0 else 0
                    print(f"   [{pct:.1f}%] {downloaded/1024/1024:.2f} / {remote_sz/1024/1024:.2f} MB ({speed:.1f} KB/s)...", flush=True)
                    last_print = downloaded

        if os.path.exists(dst_path):
            os.remove(dst_path)
        os.rename(tmp_path, dst_path)
        print(f"✓ Saved {dst_path} ({os.path.getsize(dst_path)/1024/1024:.2f} MB)", flush=True)
    except Exception as e:
        print(f"✗ Failed {filename}: {e}")
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
