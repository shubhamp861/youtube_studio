import os, json, subprocess, re, time, shutil

PROJ_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer'
DOWNLOAD_WHALE = r'C:\Users\Admin\Downloads\whale'
DOWNLOAD_NEXT = os.path.join(DOWNLOAD_WHALE, 'next')
PROJ_SCENES = os.path.join(PROJ_DIR, 'scenes')
WHALE_MP3 = os.path.join(DOWNLOAD_WHALE, 'whale.mp3')
STORYBOARD_PATH = r'C:\Users\Admin\.gemini\antigravity\brain\cb03c986-f1d6-4eeb-a60f-5e1af0beb73f\storyboard_aligned.json'

out_mp4 = os.path.join(PROJ_DIR, 'whale_vomit_perfume_explainer_1080p.mp4')
art_dir = r'C:\Users\Admin\.gemini\antigravity\brain\cb03c986-f1d6-4eeb-a60f-5e1af0beb73f\whale_verification'
os.makedirs(art_dir, exist_ok=True)

def to_sec(tc):
    p = tc.split(':')
    return float(p[0]) * 60 + float(p[1])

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

def main():
    print("=" * 65)
    print("STEP 1: COMPUTING PERFECT 0.90X SYNCHRONIZED TIMELINE")
    print("=" * 65)
    
    # 1. Total audio duration
    cmd = ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', WHALE_MP3]
    total_audio_dur = float(subprocess.check_output(cmd, text=True).strip())
    print(f"Total audio duration: {total_audio_dur:.4f}s")
    
    outro_dur = 3.50
    story_target_dur = total_audio_dur - outro_dur
    
    # 2. Detect audio silences
    cmd = [
        'ffmpeg', '-i', WHALE_MP3,
        '-af', 'silencedetect=noise=-28dB:d=0.25',
        '-f', 'null', '-'
    ]
    p = subprocess.run(cmd, stderr=subprocess.PIPE, text=True)
    silences = []
    curr = None
    for line in p.stderr.splitlines():
        if 'silence_start:' in line:
            m = re.search(r'silence_start:\s*([\d\.]+)', line)
            if m: curr = float(m.group(1))
        elif 'silence_end:' in line:
            m = re.search(r'silence_end:\s*([\d\.]+)\s*\|\s*silence_duration:\s*([\d\.]+)', line)
            if m and curr is not None:
                silences.append({
                    'start': curr,
                    'end': float(m.group(1)),
                    'mid': (curr + float(m.group(1))) / 2.0,
                    'duration': float(m.group(2))
                })
                curr = None
    print(f"Detected {len(silences)} silence intervals in voiceover.")

    # 3. Load storyboard
    with open(STORYBOARD_PATH, 'r', encoding='utf-8') as f:
        storyboard = json.load(f)

    total_script = to_sec(storyboard[-1]['end_time'])
    scale = story_target_dur / total_script
    print(f"Original script duration: {total_script:.2f}s -> Scaled story: {story_target_dur:.2f}s (Scale factor: {scale:.5f})")

    # 4. Compute monotonic cut points with tight silence snapping (max 0.35s)
    cuts = [0.0]
    last_cut = 0.0
    snapped_count = 0
    for i, s in enumerate(storyboard[:-1]):
        et_orig = to_sec(s['end_time'])
        rc = et_orig * scale
        
        # Look for silence strictly within tight 0.35s window
        best_s = None
        best_diff = 999.0
        for sil in silences:
            diff = abs(sil['mid'] - rc)
            if diff < best_diff and diff <= 0.35 and sil['mid'] > last_cut + 1.2:
                best_diff = diff
                best_s = sil
                
        if best_s:
            snap_time = round(best_s['mid'], 3)
            snapped_count += 1
        else:
            snap_time = round(rc, 3)
            
        cuts.append(snap_time)
        last_cut = snap_time

    # End of scene 125 and end of outro scene 126
    cuts.append(round(story_target_dur, 3))
    cuts.append(round(total_audio_dur, 3))
    print(f"Computed {len(cuts)-1} scene cuts (tightly snapped {snapped_count}/124 cuts to breath pauses).")

    # 5. Build final timeline, subtitles, and concat file
    final_timeline = []
    srt_cards = []
    vtt_cards = ['WEBVTT\n']
    
    for i in range(126):
        st = cuts[i]
        et = cuts[i+1]
        dur = round(et - st, 4)
        
        if i < 125:
            sid = storyboard[i]['scene_id']
            narration = storyboard[i]['narration']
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
        
        # Subtitles
        card_num = i + 1
        st_srt = format_srt_time(st)
        et_srt = format_srt_time(max(st + 0.5, et - 0.05))
        st_vtt = format_vtt_time(st)
        et_vtt = format_vtt_time(max(st + 0.5, et - 0.05))
        
        wrapped = wrap_text(narration)
        srt_cards.append(f"{card_num}\n{st_srt} --> {et_srt}\n{wrapped}\n")
        vtt_cards.append(f"{st_vtt} --> {et_vtt}\n{wrapped}\n")

    # Save subtitles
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
        # FFmpeg concat demuxer repeat requirement
        f.write(f"file '{final_timeline[-1]['image'].replace(chr(92), '/')}'\n")

    # Save final_timeline.json
    timeline_json_path = os.path.join(PROJ_DIR, 'final_timeline.json')
    with open(timeline_json_path, 'w', encoding='utf-8') as f:
        json.dump(final_timeline, f, indent=2)

    print("Subtitles, Concat file, and Timeline JSON updated.")

    # 6. Render Master Video
    print("=" * 65)
    print("STEP 2: ENCODING MASTER 1080P VIDEO WITH ACCURATE SYNCHRONIZATION")
    print("=" * 65)
    
    t0 = time.time()
    cmd = [
        'ffmpeg', '-y',
        '-f', 'concat', '-safe', '0',
        '-i', concat_txt_path,
        '-i', WHALE_MP3,
        '-i', srt_path,
        '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '18',
        '-r', '30',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ar', '44100',
        '-c:s', 'mov_text',
        '-metadata:s:s:0', 'language=eng',
        '-metadata:s:s:0', 'title=English Subtitles',
        '-shortest',
        out_mp4
    ]
    
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    while True:
        line = proc.stderr.readline()
        if not line and proc.poll() is not None:
            break
        if 'time=' in line:
            m = re.search(r'time=(\d+:\d+:\d+\.\d+)', line)
            fps = re.search(r'fps=\s*([\d\.]+)', line)
            spd = re.search(r'speed=\s*([\d\.]+x)', line)
            if m:
                fps_val = fps.group(1) if fps else '?'
                spd_val = spd.group(1) if spd else '?'
                print(f"  [Rendering] Time: {m.group(1)} | FPS: {fps_val} | Speed: {spd_val}", flush=True)

    proc.wait()
    
    if proc.returncode != 0:
        print("Render failed!")
        return False
        
    dur_render = time.time() - t0
    size_mb = os.path.getsize(out_mp4) / (1024 * 1024)
    print("=" * 65)
    print(f"RENDER COMPLETE in {dur_render:.1f}s ({dur_render/60:.2f} min). Size: {size_mb:.2f} MB")
    print("=" * 65)

    # 7. Extract QA frames
    print("STEP 3: EXTRACTING QA FRAMES AND VERIFYING SYNCHRONIZATION")
    timestamps = [
        ('01_scene_001_start.jpg', '00:00:02.500'),
        ('02_scene_060_mid.jpg', '05:30.000'),
        ('03_scene_125_punchline.jpg', '11:29.000'),
        ('04_scene_126_outro_card.jpg', '11:34.000')
    ]
    for fname, ts in timestamps:
        out_img = os.path.join(art_dir, fname)
        subprocess.run([
            'ffmpeg', '-y', '-ss', ts, '-i', out_mp4,
            '-vframes', '1', '-q:v', '2',
            out_img
        ], check=True, capture_output=True)
        print(f"Extracted QA frame: {out_img}")

    # 8. Copy to Downloads folder and Dashboard package
    shutil.copy2(out_mp4, os.path.join(DOWNLOAD_WHALE, 'whale_vomit_perfume_explainer_1080p.mp4'))
    shutil.copy2(srt_path, os.path.join(DOWNLOAD_WHALE, 'subtitles.srt'))
    shutil.copy2(vtt_path, os.path.join(DOWNLOAD_WHALE, 'subtitles.vtt'))
    
    dash_dir = r'c:\Drive-D\git_repo\youtube-automation-agent\data\photos_pipeline\ps_whale_master'
    os.makedirs(dash_dir, exist_ok=True)
    shutil.copy2(out_mp4, os.path.join(dash_dir, 'whale_vomit_perfume_explainer_1080p.mp4'))
    shutil.copy2(srt_path, os.path.join(dash_dir, 'subtitles.srt'))
    shutil.copy2(vtt_path, os.path.join(dash_dir, 'subtitles.vtt'))
    shutil.copy2(timeline_json_path, os.path.join(dash_dir, 'final_timeline.json'))
    print("Deliverables copied to Downloads and Dashboard package successfully!")
    return True

if __name__ == '__main__':
    main()
