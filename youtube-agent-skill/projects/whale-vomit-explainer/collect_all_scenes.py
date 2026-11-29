import json, os, re

log_dir = r'C:\Users\Admin\.gemini\antigravity\brain\cb03c986-f1d6-4eeb-a60f-5e1af0beb73f\.system_generated\logs'
tf = os.path.join(log_dir, 'transcript_full.jsonl')

all_scenes = {}

with open(tf, 'r', encoding='utf-8', errors='ignore') as f:
    for idx, line in enumerate(f):
        if '### S' in line and ('whale' in line or '0:00.0' in line or 'ambergris' in line or 'perfume' in line):
            # unescape
            clean_line = line.replace('\\r\\n', '\n').replace('\\n', '\n')
            matches = re.findall(r'###\s+(S\d+)\s*\|\s*(\d+:\d+\.\d+)-(\d+:\d+\.\d+)\n([^\n#]+)', clean_line)
            for sid, st, et, desc in matches:
                if sid not in all_scenes:
                    all_scenes[sid] = (st, et, desc.strip())

print(f"Total unique scenes collected: {len(all_scenes)}")
for i in range(1, 126):
    sid = f"S{i:03d}"
    if sid in all_scenes:
        st, et, d = all_scenes[sid]
    else:
        print(f"Missing {sid}!")

# Write all recovered original prompts to json
out_data = []
for i in range(1, 126):
    sid = f"S{i:03d}"
    if sid in all_scenes:
        st, et, d = all_scenes[sid]
        out_data.append({
            'scene_id': sid,
            'start_time': st,
            'end_time': et,
            'prompt': d
        })

with open(r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer\all_recovered_prompts.json', 'w', encoding='utf-8') as f:
    json.dump(out_data, f, indent=2)
print("Saved all_recovered_prompts.json successfully!")
