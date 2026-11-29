import urllib.request, os, time, sys

tunnel_url = "https://recommends-money-trends-traveler.trycloudflare.com"

def download_file(remote_audio_name, local_path):
    url = f"{tunnel_url}/api/audio/{remote_audio_name}"
    os.makedirs(os.path.dirname(local_path), exist_ok=True)
    
    # Check if already downloaded
    if os.path.exists(local_path) and os.path.getsize(local_path) > 1024 * 1024:
        print(f"Already exists: {local_path} ({os.path.getsize(local_path)} bytes)")
        return True

    print(f"Downloading {remote_audio_name} -> {local_path}...")
    req = urllib.request.Request(url, headers={"User-Agent": "VoiceStudioSync/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp, open(local_path, "wb") as out:
            total_size = int(resp.headers.get("content-length", 0))
            downloaded = 0
            block_size = 64 * 1024
            while True:
                buf = resp.read(block_size)
                if not buf:
                    break
                out.write(buf)
                downloaded += len(buf)
        print(f"✓ Downloaded {local_path} ({downloaded} / {total_size} bytes)")
        return True
    except Exception as e:
        print(f"✗ Failed {remote_audio_name}: {e}")
        if os.path.exists(local_path) and os.path.getsize(local_path) == 0:
            os.remove(local_path)
        return False

if __name__ == "__main__":
    download_file("story_4d8b949ef797476a.mp3", "___project/Amazone/output/amazon_documentary_zem_tv.mp3")
    download_file("story_362581216bbc4250.mp3", "___project/Amazone/output/amazon_documentary_marvel_explaner.mp3")
