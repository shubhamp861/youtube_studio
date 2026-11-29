import os, json, subprocess, re, shutil

PROJ_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer'
DOWNLOAD_WHALE = r'C:\Users\Admin\Downloads\whale'
DOWNLOAD_NEXT = os.path.join(DOWNLOAD_WHALE, 'next')
PROJ_SCENES = os.path.join(PROJ_DIR, 'scenes')
WHALE_MP3 = os.path.join(DOWNLOAD_WHALE, 'whale.mp3')
STORYBOARD_PATH = r'C:\Users\Admin\.gemini\antigravity\brain\cb03c986-f1d6-4eeb-a60f-5e1af0beb73f\storyboard_aligned.json'

os.makedirs(PROJ_SCENES, exist_ok=True)

# 1. Sync S126 into next folder and all images into proj_scenes
s126_source = os.path.join(PROJ_SCENES, 'S126.webp')
s126_target = os.path.join(DOWNLOAD_NEXT, 'S126.webp')
if os.path.exists(s126_source) and not os.path.exists(s126_target):
    shutil.copy2(s126_source, s126_target)
    print(f"Copied S126.webp to {s126_target}")

# Ensure all 125 webp files from DOWNLOAD_NEXT are in PROJ_SCENES
for i in range(1, 126):
    fn = f"S{i:03d}.webp"
    src = os.path.join(DOWNLOAD_NEXT, fn)
    dst = os.path.join(PROJ_SCENES, fn)
    if os.path.exists(src) and not os.path.exists(dst):
        shutil.copy2(src, dst)

print("Synchronized all scene images across project and download directories.")

# 2. Get exact duration of whale.mp3
cmd = ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', WHALE_MP3]
total_audio_dur = float(subprocess.check_output(cmd, text=True).strip())
print(f"Total audio duration: {total_audio_dur:.4f}s")

# 3. Detect silence intervals
cmd = [
    'ffmpeg', '-i', WHALE_MP3,
    '-af', 'silencedetect=noise=-28dB:d=0.25',
    '-f', 'null', '-'
]
p = subprocess.run(cmd, stderr=subprocess.PIPE, text=True)
silences = []
current_start = None
for line in p.stderr.splitlines():
    if 'silence_start:' in line:
        m = re.search(r'silence_start:\s*([\d\.]+)', line)
        if m:
            current_start = float(m.group(1))
    elif 'silence_end:' in line:
        m = re.search(r'silence_end:\s*([\d\.]+)\s*\|\s*silence_duration:\s*([\d\.]+)', line)
        if m and current_start is not None:
            silences.append({
                'start': current_start,
                'end': float(m.group(1)),
                'mid': (current_start + float(m.group(1))) / 2.0,
                'duration': float(m.group(2))
            })
            current_start = None

print(f"Detected {len(silences)} silence intervals in voiceover.")

# 4. Load storyboard
with open(STORYBOARD_PATH, 'r', encoding='utf-8') as f:
    storyboard = json.load(f)

# Outro duration
outro_dur = 3.50
story_target_dur = total_audio_dur - outro_dur

base_story_dur = sum(s['duration'] for s in storyboard)
scale = story_target_dur / base_story_dur

print(f"Base duration: {base_story_dur:.2f}s -> Scaled story duration: {story_target_dur:.2f}s (Scale factor: {scale:.4f})")

raw_cuts = []
cum = 0.0
for s in storyboard[:-1]:
    cum += s['duration'] * scale
    raw_cuts.append(cum)

# Snap to silence
snapped_cuts = []
last_cut = 0.0
snapped_count = 0
for i, rc in enumerate(raw_cuts):
    best_s = None
    best_diff = 999.0
    for s in silences:
        diff = abs(s['mid'] - rc)
        if diff < best_diff and s['mid'] > last_cut + 1.5:
            best_diff = diff
            best_s = s
    
    if best_s and best_diff <= 1.2:
        snap_time = best_s['mid']
        snapped_count += 1
    else:
        snap_time = rc
    
    snapped_cuts.append(round(snap_time, 3))
    last_cut = snap_time

print(f"Snapped {snapped_count}/{len(raw_cuts)} cuts to speech pauses.")

# Build complete 126 scene timeline
all_cuts = [0.0] + snapped_cuts + [round(story_target_dur, 3), round(total_audio_dur, 3)]

def format_srt_time(seconds):
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int(round((seconds - int(seconds)) * 1000))
    if ms >= 1000: ms = 999
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

def format_vtt_time(seconds):
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int(round((seconds - int(seconds)) * 1000))
    if ms >= 1000: ms = 999
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"

def wrap_text(text, max_chars=42):
    words = text.split()
    if len(text) <= max_chars:
        return text
    lines = []
    curr = []
    curr_len = 0
    for w in words:
        if curr_len + len(w) + (1 if curr else 0) <= max_chars:
            curr.append(w)
            curr_len += len(w) + (1 if curr else 0)
        else:
            if curr:
                lines.append(' '.join(curr))
            curr = [w]
            curr_len = len(w)
    if curr:
        lines.append(' '.join(curr))
    return '\n'.join(lines[:2])

final_timeline = []
srt_cards = []
vtt_cards = ['WEBVTT\n']

for i in range(126):
    st = all_cuts[i]
    et = all_cuts[i+1]
    dur = round(et - st, 4)
    
    if i < 125:
        s_info = storyboard[i]
        sid = s_info['scene_id']
        narration = s_info['narration']
    else:
        sid = 'S126'
        narration = 'Subscribe, and come back for more.'
    
    img_path = os.path.join(DOWNLOAD_NEXT, f"{sid}.webp")
    if not os.path.exists(img_path):
        img_path = os.path.join(PROJ_SCENES, f"{sid}.webp")

    final_timeline.append({
        'scene_id': sid,
        'scene_num': i + 1,
        'start_time': round(st, 3),
        'end_time': round(et, 3),
        'duration': dur,
        'image': img_path,
        'narration': narration
    })
    
    # Subtitle cards
    card_num = i + 1
    st_srt = format_srt_time(st)
    et_srt = format_srt_time(max(st + 0.5, et - 0.05))
    st_vtt = format_vtt_time(st)
    et_vtt = format_vtt_time(max(st + 0.5, et - 0.05))
    
    wrapped = wrap_text(narration)
    srt_cards.append(f"{card_num}\n{st_srt} --> {et_srt}\n{wrapped}\n")
    vtt_cards.append(f"{st_vtt} --> {et_vtt}\n{wrapped}\n")

# Save files
srt_path = os.path.join(PROJ_DIR, 'subtitles.srt')
vtt_path = os.path.join(PROJ_DIR, 'subtitles.vtt')
with open(srt_path, 'w', encoding='utf-8') as f:
    f.write('\n'.join(srt_cards))
with open(vtt_path, 'w', encoding='utf-8') as f:
    f.write('\n'.join(vtt_cards))

# Save concat_video.txt
concat_txt_path = os.path.join(PROJ_DIR, 'concat_video.txt')
with open(concat_txt_path, 'w', encoding='utf-8') as f:
    for s in final_timeline:
        f.write(f"file '{s['image'].replace(chr(92), '/')}'\n")
        f.write(f"duration {s['duration']:.4f}\n")
    # FFmpeg concat demuxer last file repeat
    f.write(f"file '{final_timeline[-1]['image'].replace(chr(92), '/')}'\n")

# Save final_timeline.json
timeline_json_path = os.path.join(PROJ_DIR, 'final_timeline.json')
with open(timeline_json_path, 'w', encoding='utf-8') as f:
    json.dump(final_timeline, f, indent=2)

print("=" * 60)
print(f"TIMELINE BUILD COMPLETE:")
print(f"Total scenes: {len(final_timeline)}")
print(f"Total duration: {sum(s['duration'] for s in final_timeline):.4f}s (Audio: {total_audio_dur:.4f}s)")
print(f"Saved: {srt_path}")
print(f"Saved: {vtt_path}")
print(f"Saved: {concat_txt_path}")
print(f"Saved: {timeline_json_path}")
print("=" * 60)
