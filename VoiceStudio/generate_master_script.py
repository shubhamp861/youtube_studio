import os, json

amazon_text = open("___project/Amazone/script_clean.txt", "r", encoding="utf-8").read()
arrival_text = open("___project/arrival/script_clean.txt", "r", encoding="utf-8").read()
whale_text = open("___project/whale/script_clean.txt", "r", encoding="utf-8").read()

tasks = [
    {
        "project": "Amazone",
        "file_prefix": "amazon_documentary",
        "text": amazon_text
    },
    {
        "project": "arrival",
        "file_prefix": "arrival_film_story",
        "text": arrival_text
    },
    {
        "project": "whale",
        "file_prefix": "whale_documentary",
        "text": whale_text
    }
]

voices = [
    {"name": "zem_tv", "id": "a78698c0"},
    {"name": "marvel_explaner", "id": "27cdbd84"},
    {"name": "English_insta", "id": "3d215f86"},
    {"name": "sci_fic", "id": "8b6300e7"}
]

colab_script = f'''import urllib.request, json, time, os, shutil

tasks = {json.dumps(tasks, ensure_ascii=False, indent=2)}
voices = {json.dumps(voices, ensure_ascii=False, indent=2)}

out_base_drive = "/content/drive/MyDrive/VoiceStudioBackup/outputs"
os.makedirs(out_base_drive, exist_ok=True)

local_out = "/content/outputs_ready"
os.makedirs(local_out, exist_ok=True)

print("=================================================================")
print("🚀 STARTING BATCH GENERATION: 3 SCRIPTS x 4 VOICES = 12 AUDIOS")
print("=================================================================")

total_done = 0
total_jobs = len(tasks) * len(voices)

for t in tasks:
    project = t["project"]
    file_prefix = t["file_prefix"]
    raw_text = t["text"]
    paras = [p.strip() for p in raw_text.split("\\n\\n") if p.strip()]
    
    print(f"\\n📁 PROJECT: {{project}} ({{len(paras)}} paragraphs)")
    
    proj_drive_dir = os.path.join(out_base_drive, project)
    os.makedirs(proj_drive_dir, exist_ok=True)
    
    proj_local_dir = os.path.join(local_out, project)
    os.makedirs(proj_local_dir, exist_ok=True)

    for v in voices:
        vname = v["name"]
        vid = v["id"]
        out_filename = f"{{file_prefix}}_{{vname}}.mp3"
        dst_drive = os.path.join(proj_drive_dir, out_filename)
        dst_local = os.path.join(proj_local_dir, out_filename)

        # Check if already exists in Drive
        if os.path.exists(dst_drive) and os.path.getsize(dst_drive) > 100000:
            print(f"⏭️ [{{project}} / {{vname}}] Already exists in Drive ({{os.path.getsize(dst_drive)}} bytes). Skipping.")
            shutil.copyfile(dst_drive, dst_local)
            total_done += 1
            continue

        print(f"\\n🎙️ [{{total_done+1}}/{{total_jobs}}] Generating: {{project}} with {{vname}} ({{vid}})...")
        
        payload = {{
            "chapters": [
                {{
                    "title": f"{{file_prefix}} - {{vname}}",
                    "spans": [
                        {{
                            "voice_id": vid,
                            "text": p,
                            "pause_ms_after": 500
                        }}
                        for p in paras
                    ]
                }}
            ],
            "default_voice": vid,
            "language": "Auto",
            "format": "mp3",
            "bitrate": "192k"
        }}

        req = urllib.request.Request(
            "http://localhost:3900/longform/render",
            data=json.dumps(payload).encode('utf-8'),
            headers={{"Content-Type": "application/json"}}
        )

        t0 = time.time()
        final_output = None
        try:
            with urllib.request.urlopen(req, timeout=900) as resp:
                for line in resp:
                    l = line.decode('utf-8', errors='ignore').strip()
                    if l.startswith("data: "):
                        try:
                            ev = json.loads(l[6:])
                            ev_type = ev.get("type")
                            if ev_type == "progress":
                                print(f"   [{{vname}}] Progress: {{ev.get('progress')}}% (Line {{ev.get('line')}}/{{ev.get('total_lines')}})")
                            elif ev_type == "done":
                                final_output = ev.get("output")
                                dur = ev.get("duration", 0)
                                print(f"   ✅ Done in {{time.time()-t0:.1f}}s! Audio duration: {{dur:.1f}}s")
                            elif ev_type == "error":
                                print(f"   ❌ Error: {{ev.get('error')}}")
                        except Exception as parse_e:
                            pass
        except Exception as e:
            print(f"   ❌ HTTP Request failed: {{e}}")

        if final_output:
            src = os.path.join("/root/.omnivoice/outputs", final_output)
            if os.path.exists(src):
                shutil.copyfile(src, dst_drive)
                shutil.copyfile(src, dst_local)
                print(f"   💾 Saved to Drive: {{dst_drive}} ({{os.path.getsize(dst_drive)}} bytes)")
            else:
                print(f"   ⚠️ Source file not found: {{src}}")
        
        total_done += 1
        time.sleep(2)

print(f"\\n🎉 COMPLETE! Processed {{total_done}}/{{total_jobs}} narration files.")
'''

with open("run_master_generation_on_colab.py", "w", encoding="utf-8") as f:
    f.write(colab_script)

print("Generated run_master_generation_on_colab.py successfully! File size:", len(colab_script))
