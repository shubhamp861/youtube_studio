import os, subprocess, time

PROJ_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer'
concat_video_txt = os.path.join(PROJ_DIR, 'concat_video.txt')
master_mp3 = os.path.join(PROJ_DIR, 'voiceover_master.mp3')
subtitles_srt = os.path.join(PROJ_DIR, 'subtitles.srt')
out_mp4 = os.path.join(PROJ_DIR, 'whale_vomit_perfume_explainer_1080p.mp4')

def render():
    print("=" * 60)
    print("Starting High-Fidelity 1080p Master Video Render...")
    print("Settings: libx264, CRF 18, Preset Medium, 30fps, AAC 192k, Soft-Subtitles")
    print("=" * 60)
    
    t0 = time.time()
    
    cmd = [
        'ffmpeg', '-y',
        '-f', 'concat', '-safe', '0',
        '-i', concat_video_txt,
        '-i', master_mp3,
        '-i', subtitles_srt,
        '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '18',
        '-r', '30',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-c:s', 'mov_text',
        '-metadata:s:s:0', 'language=eng',
        '-metadata:s:s:0', 'title=English Subtitles',
        '-shortest',
        out_mp4
    ]
    
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    
    # Monitor stderr for progress
    while True:
        line = proc.stderr.readline()
        if not line and proc.poll() is not None:
            break
        if 'time=' in line:
            import re
            m = re.search(r'time=(\d+:\d+:\d+\.\d+)', line)
            fps = re.search(r'fps=\s*([\d\.]+)', line)
            if m:
                fps_val = fps.group(1) if fps else '?'
                print(f"  [Rendering] Timeline position: {m.group(1)} (Speed: {fps_val} fps)...", flush=True)

    proc.wait()
    
    if proc.returncode == 0 and os.path.exists(out_mp4):
        dur_sec = time.time() - t0
        size_mb = os.path.getsize(out_mp4) / (1024 * 1024)
        print("=" * 60)
        print(f"SUCCESS! 1080p Master Render Complete in {dur_sec:.1f}s.")
        print(f"File: {out_mp4} ({size_mb:.2f} MB)")
        print("=" * 60)
    else:
        print(f"Render failed with returncode {proc.returncode}")

if __name__ == '__main__':
    render()
