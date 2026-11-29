import os, sys, json, re, time, subprocess, shutil

PROJ_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\amazon-explainer'
DOWNLOAD_AMAZON = r'C:\Users\Admin\Downloads\Amazone'
SCENES_DIR = os.path.join(PROJ_DIR, 'scenes')
AUDIO_MP3 = os.path.join(PROJ_DIR, 'voiceover.mp3')
SCRIPT_TXT = os.path.join(DOWNLOAD_AMAZON, 'amazon_script.txt')
TIMELINE_JSON = os.path.join(PROJ_DIR, 'final_timeline.json')

OUT_MP4 = os.path.join(PROJ_DIR, 'amazon_packages_explainer_1080p.mp4')
DL_OUT_MP4 = os.path.join(DOWNLOAD_AMAZON, 'amazon_packages_explainer_1080p.mp4')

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

def wrap_text(text, max_chars=40):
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
    print("STEP 1: PREPARING TIMELINE, SUBTITLES, AND CONCAT LIST")
    print("=" * 65)

    with open(TIMELINE_JSON, 'r', encoding='utf-8') as f:
        timeline = json.load(f)

    with open(SCRIPT_TXT, 'r', encoding='utf-8') as f:
        script_text = f.read()

    # Clean sentences
    lines = script_text.splitlines()
    body = []
    for line in lines:
        if line.startswith('TITLE:') or line.strip() == '---':
            continue
        if line.strip():
            body.append(line.strip())
    full_body = ' '.join(body)
    sentences = [s.strip() for s in re.split(r'(?<=[.?!])\s+', full_body) if s.strip()]

    print(f"Total timeline scenes: {len(timeline)}")
    print(f"Total script sentences: {len(sentences)}")

    # Sentence mapping by cumulative word ratio
    total_words = sum(len(s.split()) for s in sentences)
    total_dur = timeline[-1]['end']

    sentence_cum = []
    c = 0
    for s in sentences:
        c += len(s.split())
        sentence_cum.append(c / total_words)

    scene_sentences = {t['scene_num']: [] for t in timeline}
    for s_idx, s in enumerate(sentences):
        prev_c = sentence_cum[s_idx - 1] if s_idx > 0 else 0.0
        mid_frac = (prev_c + sentence_cum[s_idx]) / 2.0
        target_time = mid_frac * total_dur
        best_scene = 1
        for t in timeline:
            if t['start'] <= target_time <= t['end']:
                best_scene = t['scene_num']
                break
            elif target_time < t['start']:
                best_scene = max(1, t['scene_num'] - 1)
                break
        scene_sentences[best_scene].append(s)

    # Subtitles
    srt_cards = []
    vtt_cards = []
    card_idx = 1
    for t in timeline:
        s_num = t['scene_num']
        st = t['start']
        et = t['end']
        s_list = scene_sentences.get(s_num, [])
        if s_list:
            text = ' '.join(s_list)
            st_srt = format_srt_time(st)
            et_srt = format_srt_time(max(st + 0.5, et - 0.05))
            st_vtt = format_vtt_time(st)
            et_vtt = format_vtt_time(max(st + 0.5, et - 0.05))
            wrapped = wrap_text(text)
            srt_cards.append(f"{card_idx}\n{st_srt} --> {et_srt}\n{wrapped}\n")
            vtt_cards.append(f"{st_vtt} --> {et_vtt}\n{wrapped}\n")
            card_idx += 1

    srt_path = os.path.join(PROJ_DIR, 'subtitles.srt')
    vtt_path = os.path.join(PROJ_DIR, 'subtitles.vtt')
    with open(srt_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(srt_cards))
    with open(vtt_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(vtt_cards))

    # Concat file
    concat_txt = os.path.join(PROJ_DIR, 'concat_video.txt')
    with open(concat_txt, 'w', encoding='utf-8') as f:
        for t in timeline:
            img = os.path.join(SCENES_DIR, f"scene_{t['scene_num']:03d}.png").replace('\\', '/')
            dur = t['duration']
            f.write(f"file '{img}'\n")
            f.write(f"duration {dur:.4f}\n")
        # FFmpeg concat demuxer repeat
        last_img = os.path.join(SCENES_DIR, f"scene_{timeline[-1]['scene_num']:03d}.png").replace('\\', '/')
        f.write(f"file '{last_img}'\n")

    print(f"Generated subtitles ({len(srt_cards)} cards) and concat_video.txt.")

    # Step 2: Render Master Video
    print("=" * 65)
    print("STEP 2: ENCODING MASTER 1080P VIDEO WITH FFMPEG")
    print("=" * 65)
    print(f"Audio source: {AUDIO_MP3}")
    print(f"Output target: {OUT_MP4}")

    cmd = [
        'ffmpeg', '-y',
        '-f', 'concat', '-safe', '0',
        '-i', concat_txt,
        '-i', AUDIO_MP3,
        '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '18',
        '-r', '30',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ar', '44100',
        '-shortest',
        OUT_MP4
    ]

    t0 = time.time()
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
    render_time = time.time() - t0

    if proc.returncode != 0:
        print("ERROR: FFmpeg encoding failed!")
        sys.exit(1)

    mp4_size = os.path.getsize(OUT_MP4)
    print(f"Encoding successful in {render_time:.1f}s!")
    print(f"Rendered file size: {mp4_size:,} bytes ({mp4_size/(1024*1024):.2f} MB)")

    # Verify duration
    res = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', OUT_MP4], capture_output=True, text=True)
    out_dur = float(res.stdout.strip())
    print(f"Verified output duration: {out_dur:.2f}s ({out_dur/60:.2f} mins)")

    # Copy files to Downloads\Amazone
    print("=" * 65)
    print("STEP 3: DEPLOYING FINAL ASSETS TO DOWNLOADS FOLDER")
    print("=" * 65)
    shutil.copy2(OUT_MP4, DL_OUT_MP4)
    shutil.copy2(srt_path, os.path.join(DOWNLOAD_AMAZON, 'subtitles.srt'))
    shutil.copy2(vtt_path, os.path.join(DOWNLOAD_AMAZON, 'subtitles.vtt'))
    print(f"Copied master MP4 and subtitles to {DOWNLOAD_AMAZON}")

if __name__ == '__main__':
    main()
