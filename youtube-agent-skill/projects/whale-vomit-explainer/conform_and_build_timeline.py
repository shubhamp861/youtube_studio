import os, json, subprocess

PROJ_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer'
SCENES_DIR = os.path.join(PROJ_DIR, 'scenes')
AUDIO_DIR = os.path.join(PROJ_DIR, 'audio_raw')
SYNCED_WAV_DIR = os.path.join(PROJ_DIR, 'synced_wav')

STORYBOARD_PATH = r'C:\Users\Admin\.gemini\antigravity\brain\cb03c986-f1d6-4eeb-a60f-5e1af0beb73f\storyboard_aligned.json'
with open(STORYBOARD_PATH, 'r', encoding='utf-8') as f:
    storyboard = json.load(f)

# Always append Outro scene at the end
if not any(s.get('scene_id') == 'S126' for s in storyboard):
    storyboard.append({
        'scene_id': 'S126',
        'sentences': ['Subscribe, and come back for more.'],
        'narration': 'Subscribe, and come back for more.',
        'is_outro': True
    })

def get_duration(file_path):
    cmd = ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file_path]
    res = subprocess.check_output(cmd, text=True)
    return float(res.strip())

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
    print("Step 1: Measuring actual voice durations and conforming sample-accurate WAVs...")
    wav_list = []
    final_scenes = []
    
    total_time = 0.0
    srt_cards = []
    vtt_cards = ['WEBVTT\n']
    
    for i, s in enumerate(storyboard):
        sid = s['scene_id']
        raw_mp3 = os.path.join(AUDIO_DIR, f"{sid}.mp3")
        actual_dur = get_duration(raw_mp3)
        
        # Add 0.35s breath cushion for natural unhurried pacing
        scene_dur = round(actual_dur + 0.35, 4)
        pad_dur = round(scene_dur - actual_dur, 4)
        
        out_wav = os.path.join(SYNCED_WAV_DIR, f"{sid}.wav")
        filter_str = f"[0:a]aresample=44100,apad=pad_dur={pad_dur:.4f},atrim=0:{scene_dur:.4f}[out]"
        
        subprocess.run([
            'ffmpeg', '-y', '-i', raw_mp3,
            '-filter_complex', filter_str,
            '-map', '[out]',
            '-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2',
            out_wav
        ], check=True, capture_output=True)
        
        wav_list.append(out_wav)
        
        start_t = total_time
        end_t = total_time + scene_dur
        total_time = end_t
        
        # Subtitle card
        card_num = i + 1
        st_srt = format_srt_time(start_t)
        et_srt = format_srt_time(max(start_t + 0.5, end_t - 0.08))
        st_vtt = format_vtt_time(start_t)
        et_vtt = format_vtt_time(max(start_t + 0.5, end_t - 0.08))
        
        wrapped_narration = wrap_text(s['narration'])
        srt_cards.append(f"{card_num}\n{st_srt} --> {et_srt}\n{wrapped_narration}\n")
        vtt_cards.append(f"{st_vtt} --> {et_vtt}\n{wrapped_narration}\n")
        
        img_p = os.path.join(SCENES_DIR, f"{sid}.webp")
        if not os.path.exists(img_p):
            img_p = os.path.join(SCENES_DIR, f"{sid}.jpg")

        final_scenes.append({
            'scene_id': sid,
            'scene_num': card_num,
            'start_time': round(start_t, 3),
            'end_time': round(end_t, 3),
            'duration': scene_dur,
            'image': img_p,
            'narration': s['narration']
        })
        
        if (i + 1) % 25 == 0 or i == len(storyboard) - 1:
            print(f"  Conformed {i+1}/125 WAVs ({total_time:.1f}s elapsed)...")

    # Save subtitles
    with open(os.path.join(PROJ_DIR, 'subtitles.srt'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(srt_cards))
    with open(os.path.join(PROJ_DIR, 'subtitles.vtt'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(vtt_cards))
    print(f"Saved subtitles.srt and subtitles.vtt (125 caption cards).")

    # Step 2: Lossless WAV Concatenation
    concat_wav_txt = os.path.join(PROJ_DIR, 'concat_wav.txt')
    with open(concat_wav_txt, 'w', encoding='utf-8') as f:
        for w in wav_list:
            f.write(f"file '{w.replace(chr(92), '/')}'\n")

    master_raw_wav = os.path.join(PROJ_DIR, 'master_raw.wav')
    print("Concatenating master audio...")
    subprocess.run([
        'ffmpeg', '-y', '-f', 'concat', '-safe', '0',
        '-i', concat_wav_txt,
        '-c', 'copy',
        master_raw_wav
    ], check=True, capture_output=True)

    # Step 3: Broadcast Loudness Normalization (-16.3 LUFS)
    master_mp3 = os.path.join(PROJ_DIR, 'voiceover_master.mp3')
    print("Normalizing master audio with dynaudnorm...")
    subprocess.run([
        'ffmpeg', '-y', '-i', master_raw_wav,
        '-filter_complex', 'dynaudnorm=f=200:g=15:m=10.0:r=0.9',
        '-c:a', 'libmp3lame', '-b:a', '192k',
        master_mp3
    ], check=True, capture_output=True)

    master_dur = get_duration(master_mp3)
    print(f"Master voiceover ready: {master_dur:.2f} seconds ({master_dur/60:.2f} minutes).")

    # Step 4: Write Concat Video List for FFmpeg
    concat_video_txt = os.path.join(PROJ_DIR, 'concat_video.txt')
    with open(concat_video_txt, 'w', encoding='utf-8') as f:
        for s in final_scenes:
            f.write(f"file '{s['image'].replace(chr(92), '/')}'\n")
            f.write(f"duration {s['duration']:.4f}\n")
        # Final image repeat per FFmpeg concat demuxer requirement
        f.write(f"file '{final_scenes[-1]['image'].replace(chr(92), '/')}'\n")

    print("Saved concat_video.txt with 125 image cuts.")

    with open(os.path.join(PROJ_DIR, 'final_timeline.json'), 'w', encoding='utf-8') as f:
        json.dump(final_scenes, f, indent=2)

if __name__ == '__main__':
    main()
