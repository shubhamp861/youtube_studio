import os, shutil

SRC_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer'
DEST_DIR = r'c:\Drive-D\git_repo\youtube-automation-agent\data\photos_pipeline\ps_whale_master'
os.makedirs(DEST_DIR, exist_ok=True)

files = [
    ('whale_vomit_perfume_explainer_1080p.mp4', 'production_master_1080p.mp4'),
    ('voiceover_master.mp3', 'voiceover_master.mp3'),
    ('subtitles.srt', 'subtitles.srt'),
    ('subtitles.vtt', 'subtitles.vtt'),
    ('concat_video.txt', 'concat_video.txt'),
    ('final_timeline.json', 'final_timeline.json')
]

for src_name, dst_name in files:
    s = os.path.join(SRC_DIR, src_name)
    d = os.path.join(DEST_DIR, dst_name)
    if os.path.exists(s):
        shutil.copy2(s, d)
        print(f"Copied {src_name} -> {dst_name}")

print("Dashboard package ready at:", DEST_DIR)
