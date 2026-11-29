import urllib.request, os, time, sys

tunnel = "https://recommends-money-trends-traveler.trycloudflare.com"
out_dir = "___project/Amazone/output"
os.makedirs(out_dir, exist_ok=True)

files_to_download = [
    ("story_4d8b949ef797476a.mp3", "amazon_documentary_zem_tv.mp3", 12203691),
    ("story_362581216bbc4250.mp3", "amazon_documentary_marvel_explaner.mp3", 15580011),
    ("story_071cc28c2c9340fd.mp3", "amazon_documentary_English_insta.mp3", 14421221),
    ("story_bffff6072c594f3c.mp3", "amazon_documentary_sci_fic.mp3", 13951814)
]

for src, dst_name, expected_size in files_to_download:
    dst_path = os.path.join(out_dir, dst_name)
    if os.path.exists(dst_path) and os.path.getsize(dst_path) == expected_size:
        print(f"✓ Already fully downloaded: {dst_name} ({expected_size/1024/1024:.2f} MB)")
        continue

    url = f"{tunnel}/api/audio/{src}"
    print(f"\n⬇️ Downloading {dst_name} ({expected_size/1024/1024:.2f} MB)...", flush=True)
    
    tmp_path = dst_path + ".tmp"
    req = urllib.request.Request(url, headers={"User-Agent": "VoiceStudioLocal/1.0"})
    
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=120) as resp, open(tmp_path, "wb") as f:
        downloaded = 0
        chunk_size = 128 * 1024
        last_print = 0
        while True:
            chunk = resp.read(chunk_size)
            if not chunk:
                break
            f.write(chunk)
            downloaded += len(chunk)
            pct = (downloaded / expected_size) * 100
            if downloaded - last_print > 1024 * 1024 or downloaded == expected_size:
                elapsed = time.time() - t0
                speed = (downloaded / 1024 / elapsed) if elapsed > 0 else 0
                print(f"   [{pct:.1f}%] {downloaded/1024/1024:.2f} / {expected_size/1024/1024:.2f} MB ({speed:.1f} KB/s)...", flush=True)
                last_print = downloaded

    if os.path.exists(dst_path):
        os.remove(dst_path)
    os.rename(tmp_path, dst_path)
    print(f"✓ Successfully saved {dst_path} ({os.path.getsize(dst_path)/1024/1024:.2f} MB)", flush=True)

print("\n🎉 ALL 4 AMAZON DOCUMENTARY AUDIOS ARE DOWNLOADED & READY!")
