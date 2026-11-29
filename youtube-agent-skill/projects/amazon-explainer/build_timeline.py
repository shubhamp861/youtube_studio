import os, json, re

proj_dir = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\amazon-explainer'
prompts_file = r'C:\Users\Admin\Downloads\Amazone\amazon_image_prompts.txt'

with open(prompts_file, 'r', encoding='utf-8') as f:
    prompts_text = f.read()

# Extract scene headers: ### S001 | 0:00-0:05
pattern = re.compile(r'###\s*(S\d+)\s*\|\s*(\d+):(\d+)-(\d+):(\d+)')
matches = pattern.findall(prompts_text)
print(f'Found {len(matches)} scene prompt headers.')

scenes = []
for m in matches:
    sid, m1, s1, m2, s2 = m
    t_start = int(m1) * 60 + int(s1)
    t_end = int(m2) * 60 + int(s2)
    scenes.append({
        'id': sid,
        't_start_base': t_start,
        't_end_base': t_end,
        'dur_base': t_end - t_start
    })

total_base = scenes[-1]['t_end_base']
print(f'First scene: {scenes[0]}, Last scene: {scenes[-1]}, Total base duration: {total_base}s')

# Load silences
with open(os.path.join(proj_dir, 'silences.json'), 'r') as f:
    silences = json.load(f)

total_audio = 720.950
scale = total_audio / total_base
print(f'Proportional scale factor: {scale:.5f}')

# Proportional scaling with silence snapping
snapped_cuts = [0.0]
for i in range(len(scenes) - 1):
    raw_cut = scenes[i]['t_end_base'] * scale
    # Find nearest silence middle within +/- 0.45s
    best_snap = raw_cut
    best_dist = 0.45
    for s in silences:
        s_mid = (s['start'] + s['end']) / 2.0
        dist = abs(s_mid - raw_cut)
        if dist < best_dist:
            best_dist = dist
            best_snap = s_mid
    # Ensure monotonic and at least 1.0s duration
    if best_snap <= snapped_cuts[-1] + 1.0:
        best_snap = max(snapped_cuts[-1] + 1.0, raw_cut)
    snapped_cuts.append(best_snap)

snapped_cuts.append(total_audio)

final_timeline = []
for i in range(len(scenes)):
    s_start = snapped_cuts[i]
    s_end = snapped_cuts[i+1]
    final_timeline.append({
        'scene_num': i + 1,
        'id': scenes[i]['id'],
        'start': round(s_start, 3),
        'end': round(s_end, 3),
        'duration': round(s_end - s_start, 3),
        'image': os.path.join(proj_dir, 'scenes', f'scene_{i+1:03d}.png')
    })

# Verify
min_dur = min(x['duration'] for x in final_timeline)
max_dur = max(x['duration'] for x in final_timeline)
print(f'Calculated {len(final_timeline)} scenes.')
print(f'Min duration: {min_dur:.2f}s, Max duration: {max_dur:.2f}s')
print(f'Start: {final_timeline[0]["start"]}, End: {final_timeline[-1]["end"]}')

out_json = os.path.join(proj_dir, 'final_timeline.json')
with open(out_json, 'w') as f:
    json.dump(final_timeline, f, indent=2)

print(f'Saved {out_json}')
