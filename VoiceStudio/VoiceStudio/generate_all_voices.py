import urllib.request, json, time, os, shutil, subprocess

script_path = "/content/VoiceStudio/___project/whale/script_clean.txt"
if not os.path.exists(script_path):
    script_path = "/content/VoiceStudio/backend/test_script.txt"

with open("/content/VoiceStudio/script_clean.txt", "r", encoding="utf-8") as f:
    raw = f.read()

paras = [p.strip() for p in raw.split("\n\n") if p.strip()]
print(f"Loaded {len(paras)} paragraphs for documentary.")

voices = [
    {"name": "English_insta", "id": "3d215f86", "lang": "en"},
    {"name": "marvel_explaner", "id": "27cdbd84", "lang": "en"},
    {"name": "sci_fic", "id": "8b6300e7", "lang": "en"},
    {"name": "zem_tv", "id": "a78698c0", "lang": "en"},
]

out_dir = "/content/drive/MyDrive/VoiceStudioBackup/outputs"
os.makedirs(out_dir, exist_ok=True)

for v in voices:
    vname = v["name"]
    vid = v["id"]
    lang = v["lang"]
    print(f"\n=======================================================")
    print(f"🎙️ STARTING GENERATION FOR: {vname} ({vid})")
    print(f"=======================================================")

    payload = {
        "chapters": [
            {
                "title": f"Whale Documentary - {vname}",
                "spans": [
                    {
                        "voice_id": vid,
                        "text": p,
                        "pause_ms_after": 600
                    }
                    for p in paras
                ]
            }
        ],
        "default_voice": vid,
        "language": lang,
        "format": "mp3",
        "bitrate": "192k"
    }

    req = urllib.request.Request(
        "http://localhost:3900/longform/render",
        data=json.dumps(payload).encode('utf-8'),
        headers={"Content-Type": "application/json"}
    )

    t0 = time.time()
    final_output = None
    try:
        with urllib.request.urlopen(req, timeout=600) as resp:
            for line in resp:
                l = line.decode('utf-8', errors='ignore').strip()
                if l.startswith("data: "):
                    try:
                        ev = json.loads(l[6:])
                        ev_type = ev.get("type")
                        if ev_type == "progress":
                            print(f"[{vname}] Progress: {ev.get('progress')}% - Line {ev.get('line')}/{ev.get('total_lines')}")
                        elif ev_type == "done":
                            final_output = ev.get("output")
                            dur = ev.get("duration", 0)
                            print(f"✅ [{vname}] DONE! Output: {final_output} (Duration: {dur:.1f}s, Time: {time.time()-t0:.1f}s)")
                        elif ev_type == "error":
                            print(f"❌ [{vname}] Error: {ev.get('error')}")
                    except:
                        pass
    except Exception as e:
        print(f"❌ [{vname}] Request failed: {e}")

    if final_output:
        src = os.path.join("/root/.omnivoice/outputs", final_output)
        dst_name = f"whale_documentary_{vname}.mp3"
        dst = os.path.join(out_dir, dst_name)
        if os.path.exists(src):
            shutil.copyfile(src, dst)
            print(f"💾 Copied to Google Drive: {dst}")

print("\n🎉 ALL 4 VOICES COMPLETED!")
