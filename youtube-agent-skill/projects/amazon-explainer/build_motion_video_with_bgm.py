import os, sys, json, time, subprocess, shutil
from concurrent.futures import ThreadPoolExecutor, as_completed

PROJ_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\amazon-explainer'
DOWNLOAD_AMAZON = r'C:\Users\Admin\Downloads\Amazone'
SCENES_DIR = os.path.join(PROJ_DIR, 'scenes')
CLIPS_DIR = os.path.join(PROJ_DIR, 'motion_clips')
os.makedirs(CLIPS_DIR, exist_ok=True)

TIMELINE_JSON = os.path.join(PROJ_DIR, 'final_timeline.json')
VOICEOVER_MP3 = os.path.join(PROJ_DIR, 'voiceover.mp3')
BGM_MP3 = os.path.join(DOWNLOAD_AMAZON, 'Too Late Now - Go By Ocean _ Ryan McCaffrey.mp3')
SRT_PATH = os.path.join(PROJ_DIR, 'subtitles.srt')

FINAL_VIDEO_RAW = os.path.join(PROJ_DIR, 'motion_video_raw.mp4')
OUT_MP4 = os.path.join(PROJ_DIR, 'amazon_packages_explainer_1080p.mp4')
DL_OUT_MP4 = os.path.join(DOWNLOAD_AMAZON, 'amazon_packages_explainer_1080p.mp4')

def get_motion_filter(motion_type, frames):
    if motion_type == 0:
        # Slow Zoom In towards center
        return f"zoompan=z='min(zoom+0.0006,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s=1920x1080:fps=30"
    elif motion_type == 1:
        # Slow Zoom Out from center
        return f"zoompan=z='if(eq(on,1),1.08,max(1.0,zoom-0.0006))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s=1920x1080:fps=30"
    elif motion_type == 2:
        # Slow Pan Left to Right
        return f"zoompan=z='1.06':x='(on/{frames})*(iw-iw/zoom)':y='ih/2-(ih/zoom/2)':d={frames}:s=1920x1080:fps=30"
    else:
        # Slow Pan Right to Left
        return f"zoompan=z='1.06':x='(1-on/{frames})*(iw-iw/zoom)':y='ih/2-(ih/zoom/2)':d={frames}:s=1920x1080:fps=30"

def render_scene_clip(item):
    scene_num = item['scene_num']
    dur = item['duration']
    frames = max(30, int(round(dur * 30)))
    img_path = os.path.join(SCENES_DIR, f'scene_{scene_num:03d}.png')
    out_clip = os.path.join(CLIPS_DIR, f'clip_{scene_num:03d}.mp4')
    
    # Check if already rendered and valid
    if os.path.exists(out_clip) and os.path.getsize(out_clip) > 50000:
        return scene_num, True

    motion_type = (scene_num - 1) % 4
    vf = get_motion_filter(motion_type, frames)

    cmd = [
        'ffmpeg', '-y',
        '-loop', '1',
        '-i', img_path,
        '-vf', vf,
        '-t', f"{dur:.4f}",
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '18',
        '-pix_fmt', 'yuv420p',
        out_clip
    ]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return scene_num, (res.returncode == 0)

def main():
    print("=" * 65)
    print("STEP 1: RENDERING 127 SCENES WITH DYNAMIC CAMERA MOTION")
    print("=" * 65)

    with open(TIMELINE_JSON, 'r', encoding='utf-8') as f:
        timeline = json.load(f)

    total_scenes = len(timeline)
    print(f"Total scenes to process: {total_scenes}")

    t0 = time.time()
    completed = 0
    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = {executor.submit(render_scene_clip, item): item['scene_num'] for item in timeline}
        for future in as_completed(futures):
            s_num, ok = future.result()
            completed += 1
            if completed % 10 == 0 or completed == total_scenes:
                print(f"  [Motion Rendering] {completed}/{total_scenes} scenes ready ({time.time()-t0:.1f}s elapsed)...", flush=True)

    print(f"All {total_scenes} motion clips generated in {time.time()-t0:.1f}s!")

    # Step 2: Concat all motion clips
    print("=" * 65)
    print("STEP 2: CONCATENATING MOTION CLIPS")
    print("=" * 65)

    concat_list_path = os.path.join(PROJ_DIR, 'motion_concat.txt')
    with open(concat_list_path, 'w', encoding='utf-8') as f:
        for item in timeline:
            clip_path = os.path.join(CLIPS_DIR, f"clip_{item['scene_num']:03d}.mp4").replace('\\', '/')
            f.write(f"file '{clip_path}'\n")

    t1 = time.time()
    concat_cmd = [
        'ffmpeg', '-y',
        '-f', 'concat', '-safe', '0',
        '-i', concat_list_path,
        '-c', 'copy',
        FINAL_VIDEO_RAW
    ]
    res_concat = subprocess.run(concat_cmd, capture_output=True, text=True)
    if res_concat.returncode != 0:
        print("ERROR during concat:", res_concat.stderr)
        sys.exit(1)

    print(f"Concatenated raw motion video in {time.time()-t1:.1f}s.")

    # Step 3: Mix Voiceover + Background Music & Mux Final Video
    print("=" * 65)
    print("STEP 3: MIXING BGM WITH VOICEOVER AND MUXING MASTER VIDEO")
    print("=" * 65)
    print(f"Voiceover: {VOICEOVER_MP3}")
    print(f"BGM:       {BGM_MP3}")
    print(f"Subtitles: {SRT_PATH}")

    # BGM volume is set to 0.13 with 4.5s smooth fade out at end of video
    total_audio_dur = 720.95
    fade_start = total_audio_dur - 4.5

    mux_cmd = [
        'ffmpeg', '-y',
        '-i', FINAL_VIDEO_RAW,
        '-i', VOICEOVER_MP3,
        '-stream_loop', '-1',
        '-i', BGM_MP3,
        '-filter_complex', f"[1:a]volume=1.0[v];[2:a]volume=0.13,afade=t=out:st={fade_start:.1f}:d=4.5[bgm];[v][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]",
        '-map', '0:v:0',
        '-map', '[aout]',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ar', '44100',
        '-shortest',
        OUT_MP4
    ]

    t2 = time.time()
    res_mux = subprocess.run(mux_cmd, capture_output=True, text=True)
    if res_mux.returncode != 0:
        print("ERROR during final mux:", res_mux.stderr)
        sys.exit(1)

    print(f"Final mux completed in {time.time()-t2:.1f}s!")

    # Verify duration
    res_probe = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', OUT_MP4], capture_output=True, text=True)
    out_dur = float(res_probe.stdout.strip())
    out_size = os.path.getsize(OUT_MP4)
    print(f"Output File: {OUT_MP4}")
    print(f"Verified Duration: {out_dur:.2f}s ({out_dur/60:.2f} mins)")
    print(f"File Size: {out_size:,} bytes ({out_size/(1024*1024):.2f} MB)")

    # Step 4: Deploy to Downloads
    print("=" * 65)
    print("STEP 4: DEPLOYING MASTER VIDEO TO DOWNLOADS FOLDER")
    print("=" * 65)
    shutil.copy2(OUT_MP4, DL_OUT_MP4)
    print(f"Successfully updated master video at: {DL_OUT_MP4}")

if __name__ == '__main__':
    main()
