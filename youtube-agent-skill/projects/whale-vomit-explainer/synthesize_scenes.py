import os, json, subprocess, asyncio, shutil
import edge_tts

PROJ_DIR = r'c:\Drive-D\git_repo\youtube-agent-skill\projects\whale-vomit-explainer'
SCENES_DIR = os.path.join(PROJ_DIR, 'scenes')
AUDIO_DIR = os.path.join(PROJ_DIR, 'audio_raw')
SYNCED_WAV_DIR = os.path.join(PROJ_DIR, 'synced_wav')

os.makedirs(AUDIO_DIR, exist_ok=True)
os.makedirs(SYNCED_WAV_DIR, exist_ok=True)

# Load aligned storyboard
STORYBOARD_PATH = r'C:\Users\Admin\.gemini\antigravity\brain\cb03c986-f1d6-4eeb-a60f-5e1af0beb73f\storyboard_aligned.json'
with open(STORYBOARD_PATH, 'r', encoding='utf-8') as f:
    storyboard = json.load(f)

print(f"Loaded {len(storyboard)} storyboard scenes.")

async def synthesize_all():
    voice = "en-US-ChristopherNeural"
    rate = "-3%"
    print(f"Starting neural TTS synthesis for 125 scenes using {voice} (rate: {rate})...")
    
    for i, s in enumerate(storyboard):
        sid = s['scene_id']
        text = s['narration']
        mp3_path = os.path.join(AUDIO_DIR, f"{sid}.mp3")
        
        # Synthesize with edge-tts
        communicate = edge_tts.Communicate(text, voice, rate=rate)
        await communicate.save(mp3_path)
        
        if (i + 1) % 15 == 0 or i == len(storyboard) - 1:
            print(f"  Synthesized {i+1}/125: {sid}...")

asyncio.run(synthesize_all())
print("All 125 raw scene audio files synthesized successfully!")
