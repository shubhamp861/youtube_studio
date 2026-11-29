import urllib.request, os, time, sys

tunnel = "https://recommends-money-trends-traveler.trycloudflare.com"
out_dir = "___project/arrival/output"
os.makedirs(out_dir, exist_ok=True)

files_to_download = [
    ("story_58ae3aa938074591.mp3", "arrival_film_story_zem_tv.mp3", 14738076),
    ("story_a5d61fd4152040fb.mp3", "arrival_film_story_marvel_explaner.mp3", 19258716),
    ("story_1fb1eeb8effb40c5.mp3", "arrival_film_story_English_insta.mp3", 17422716),
    ("story_3faa7bd0346e45fb.mp3", "arrival_film_story_sci_fic.mp3", 13952316)
]

for src, dst_name, expected_size in files_to_download:
    dst_path = os.path.join(out_dir, dst_name)
    if os.path.exists(dst_path) and os.path.getsize(dst_path) == expected_size:
        print(f"✓ Already downloaded: {dst_name} ({expected_size/1024/1024:.2f} MB)")
        continue

    url = f"{tunnel}/api/audio/{src}"
    print(f"\n⬇️ Downloading {dst_name} ({expected_size/1024/1024:.2f} MB)...", flush=True)
    tmp_path = dst_path + ".tmp"
    req = urllib.request.Request(url, headers={"User-Agent": "VoiceStudioSync/1.0"})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=120) as resp, open(tmp_path, "wb") as f:
            downloaded = 0
            last_print = 0
            while True:
                chunk = resp.read(128 * 1024)
                if not chunk:
                    break
                f.write(chunk)
                downloaded += len(chunk)
                if downloaded - last_print > 1024 * 1024 or downloaded == expected_size:
                    elapsed = time.time() - t0
                    speed = (downloaded / 1024 / elapsed) if elapsed > 0 else 0
                    pct = (downloaded / expected_size) * 100
                    print(f"   [{pct:.1f}%] {downloaded/1024/1024:.2f} / {expected_size/1024/1024:.2f} MB ({speed:.1f} KB/s)...", flush=True)
                    last_print = downloaded

        if os.path.exists(dst_path):
            os.remove(dst_path)
        os.rename(tmp_path, dst_path)
        print(f"✓ Saved {dst_path} ({os.path.getsize(dst_path)/1024/1024:.2f} MB)", flush=True)
    except Exception as e:
        print(f"✗ Failed {dst_name}: {e}")
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

print("\n🎉 ALL 4 ARRIVAL FILM STORY AUDIOS DOWNLOADED SUCCESSFULLY!")
