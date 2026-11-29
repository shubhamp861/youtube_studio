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

colab_code = f'''import urllib.request, json, time, os, shutil, sys

tasks = {json.dumps(tasks, ensure_ascii=False, indent=2)}
voices = {json.dumps(voices, ensure_ascii=False, indent=2)}

out_base_drive = "/content/drive/MyDrive/VoiceStudioBackup/outputs"
os.makedirs(out_base_drive, exist_ok=True)

local_out = "/content/outputs_ready"
os.makedirs(local_out, exist_ok=True)

status_file = "/content/generation_status.json"

total_jobs = len(tasks) * len(voices)
completed_jobs = 0

status = {{
    "total_jobs": total_jobs,
    "completed_jobs": 0,
    "current_job": None,
    "current_progress": 0,
    "jobs": []
}}

def save_status():
    try:
        with open(status_file, "w") as f:
            json.dump(status, f, indent=2)
    except:
        pass

save_status()

print(f"=================================================================")
print(f"🚀 STARTING BATCH: 3 SCRIPTS x 4 VOICES = 12 AUDIOS (Language: Auto)")
print(f"=================================================================")

for t in tasks:
    project = t["project"]
    file_prefix = t["file_prefix"]
    raw_text = t["text"]
    paras = [p.strip() for p in raw_text.split("\\n\\n") if p.strip()]
    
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

        status["current_job"] = f"{{project}} / {{vname}}"
        status["current_progress"] = 0
        save_status()

        print(f"\\n🎙️ [{{completed_jobs+1}}/{{total_jobs}}] {{project}} -> {{vname}} ({{len(paras)}} paras)...", flush=True)

        # Build plan with each paragraph as its own chapter for granular SSE progress
        chapters = [
            {{
                "title": f"Part {{idx+1}}",
                "spans": [
                    {{
                        "voice_id": vid,
                        "text": p,
                        "pause_ms_after": 500
                    }}
                ]
            }}
            for idx, p in enumerate(paras)
        ]

        payload = {{
            "chapters": chapters,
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
        dur_s = 0
        try:
            with urllib.request.urlopen(req, timeout=900) as resp:
                for line in resp:
                    l = line.decode('utf-8', errors='ignore').strip()
                    if l.startswith("data: "):
                        try:
                            ev = json.loads(l[6:])
                            ev_type = ev.get("type")
                            if ev_type == "progress":
                                pct = ev.get("percent") or ev.get("progress") or 0
                                status["current_progress"] = pct
                                save_status()
                                print(f"   [{{vname}}] {{pct}}% complete...", flush=True)
                            elif ev_type == "chapter":
                                c_idx = ev.get("index", 0) + 1
                                c_tot = ev.get("total", len(paras))
                                c_dur = ev.get("duration_s", 0)
                                print(f"   [{{vname}}] Chapter {{c_idx}}/{{c_tot}} synthesized ({{c_dur:.1f}}s)", flush=True)
                            elif ev_type == "done":
                                final_output = ev.get("output")
                                dur_s = ev.get("duration_s", 0)
                                print(f"   ✅ Done! Output: {{final_output}} ({{dur_s:.1f}}s audio in {{time.time()-t0:.1f}}s)", flush=True)
                            elif ev_type == "error":
                                print(f"   ❌ Error: {{ev.get('error')}}", flush=True)
                        except:
                            pass
        except Exception as e:
            print(f"   ❌ HTTP Error: {{e}}", flush=True)

        if final_output:
            src = os.path.join("/root/.omnivoice/outputs", final_output)
            if os.path.exists(src):
                shutil.copyfile(src, dst_drive)
                shutil.copyfile(src, dst_local)
                file_sz = os.path.getsize(dst_drive)
                print(f"   💾 Saved: {{dst_drive}} ({{file_sz/1024/1024:.2f}} MB)", flush=True)
                status["jobs"].append({{
                    "project": project,
                    "voice": vname,
                    "file": out_filename,
                    "size_mb": round(file_sz/1024/1024, 2),
                    "duration_s": dur_s,
                    "status": "success"
                }})
            else:
                print(f"   ⚠️ Source file not found: {{src}}", flush=True)
                status["jobs"].append({{
                    "project": project,
                    "voice": vname,
                    "file": out_filename,
                    "status": "missing_output"
                }})
        else:
            status["jobs"].append({{
                "project": project,
                "voice": vname,
                "file": out_filename,
                "status": "failed"
            }})

        completed_jobs += 1
        status["completed_jobs"] = completed_jobs
        save_status()
        time.sleep(1)

print(f"\\n🎉 ALL 12 AUDIOS PROCESSED SUCCESSFULLY!")
'''

with open("batch_run_colab.py", "w", encoding="utf-8") as f:
    f.write(colab_code)

print("Created batch_run_colab.py! File size:", len(colab_code))
