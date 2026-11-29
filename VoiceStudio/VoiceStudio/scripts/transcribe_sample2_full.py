import json
import os
import time
from faster_whisper import WhisperModel

workspace = r"C:\Drive-D\git_repo\VoiceStudio"
mp3_path = os.path.join(workspace, "sample", "sample_2.mp3")
json_path = os.path.join(workspace, "sample", "sample_2_transcript.json")
txt_path = os.path.join(workspace, "sample", "sample_2_transcript.txt")

print(f"Loading Whisper base model on CPU...")
t0 = time.time()
model = WhisperModel("base", device="cpu", compute_type="int8")

print(f"Transcribing {mp3_path} (673.8s)...")
segments, info = model.transcribe(mp3_path)
print(f"Detected language: {info.language} (probability: {info.language_probability:.2f})")

results = []
full_text = []

for s in segments:
    entry = {"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip()}
    results.append(entry)
    full_text.append(s.text.strip())

with open(json_path, "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)

with open(txt_path, "w", encoding="utf-8") as f:
    f.write("\n".join(full_text))

dur = time.time() - t0
words = sum(len(t.split()) for t in full_text)
print(f"Transcription complete in {dur:.1f}s.")
print(f"Saved: {len(results)} segments, {words} words.")
