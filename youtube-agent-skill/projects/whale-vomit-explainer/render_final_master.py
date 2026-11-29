import os, subprocess, time, sys

PROJ_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer'
concat_video_txt = os.path.join(PROJ_DIR, 'concat_video.txt')
whale_mp3 = r'C:\Users\Admin\Downloads\whale\whale.mp3'
subtitles_srt = os.path.join(PROJ_DIR, 'subtitles.srt')
out_mp4 = os.path.join(PROJ_DIR, 'whale_vomit_perfume_explainer_1080p.mp4')

def render():
    print("=" * 65)
    print("STARTING 1080P MASTER VIDEO RENDER")
    print(f"Video input: {concat_video_txt}")
    print(f"Audio input: {whale_mp3}")
    print(f"Subtitles:   {subtitles_srt}")
    print(f"Output MP4:  {out_mp4}")
    print("Settings: 1920x1080, 30fps, libx264 CRF 18, Preset Fast, AAC 192k")
    print("=" * 65)
    
    t0 = time.time()
    
    cmd = [
        'ffmpeg', '-y',
        '-f', 'concat', '-safe', '0',
        '-i', concat_video_txt,
        '-i', whale_mp3,
        '-i', subtitles_srt,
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
    
    import re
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
    
    if proc.returncode == 0 and os.path.exists(out_mp4):
        dur_sec = time.time() - t0
        size_mb = os.path.getsize(out_mp4) / (1024 * 1024)
        print("=" * 65)
        print(f"RENDER SUCCESSFUL! Completed in {dur_sec:.1f}s ({dur_sec/60:.2f} min).")
        print(f"Master Video: {out_mp4} ({size_mb:.2f} MB)")
        print("=" * 65)
        return True
    else:
        print(f"Render failed with returncode {proc.returncode}")
        return False

if __name__ == '__main__':
    ok = render()
    if not ok:
        sys.exit(1)
