import urllib.request, json, time, os, shutil, sys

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

colab_script = f'''import urllib.request, json, time, os, shutil, sys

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

print("=================================================================", flush=True)
print("🚀 STARTING AUTOMATED GENERATION: 3 SCRIPTS x 4 VOICES = 12 AUDIOS", flush=True)
print("   Language: Auto | Format: MP3 | Watchdog: 1800s", flush=True)
print("=================================================================", flush=True)

job_idx = 0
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
        job_idx += 1
        vname = v["name"]
        vid = v["id"]
        out_filename = f"{{file_prefix}}_{{vname}}.mp3"
        dst_drive = os.path.join(proj_drive_dir, out_filename)
        dst_local = os.path.join(proj_local_dir, out_filename)

        # Skip if already exists and size > 1MB
        if os.path.exists(dst_drive) and os.path.getsize(dst_drive) > 1024 * 1024:
            file_sz = os.path.getsize(dst_drive)
            print(f"\\n⏩ [{{job_idx}}/{{total_jobs}}] ALREADY DONE: {{project}} -> {{vname}} ({{file_sz/1024/1024:.2f}} MB)", flush=True)
            if not os.path.exists(dst_local):
                shutil.copyfile(dst_drive, dst_local)
            status["jobs"].append({{
                "project": project,
                "voice": vname,
                "file": out_filename,
                "size_mb": round(file_sz/1024/1024, 2),
                "status": "success"
            }})
            completed_jobs += 1
            status["completed_jobs"] = completed_jobs
            save_status()
            continue

        status["current_job"] = f"{{project}} / {{vname}}"
        status["current_progress"] = 0
        save_status()

        print(f"\\n🎙️ [{{job_idx}}/{{total_jobs}}] RENDERING: {{project}} -> {{vname}} ({{len(paras)}} paras)...", flush=True)

        # Group 2 paragraphs per chapter for fast rendering and minimal watermark overhead
        chapters = []
        chunk_size = 2
        for c_idx in range(0, len(paras), chunk_size):
            chunk = paras[c_idx:c_idx + chunk_size]
            spans = [
                {{
                    "voice_id": vid,
                    "text": p,
                    "pause_ms_after": 500
                }}
                for p in chunk
            ]
            chapters.append({{
                "title": f"Part {{c_idx//chunk_size + 1}}",
                "spans": spans
            }})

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
            with urllib.request.urlopen(req, timeout=1200) as resp:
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
                            elif ev_type == "chapter":
                                c_i = ev.get("index", 0) + 1
                                c_tot = ev.get("total", len(chapters))
                                c_dur = ev.get("duration_s", 0)
                                print(f"   [{{vname}}] Chapter {{c_i}}/{{c_tot}} rendered ({{c_dur:.1f}}s)", flush=True)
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
        time.sleep(2)

print("\\n🎉 BATCH COMPLETED! All jobs processed.", flush=True)
'''

with open("generate_batch_colab.py", "w", encoding="utf-8") as f:
    f.write(colab_script)

print("Generated generate_batch_colab.py! Size:", len(colab_script))
