import json, requests

API_KEY = 'AQ.Ab8RN6IwcZIsTIB_ZEo_CGLT_bSkNNEISVmIvjPJ2LnWZInHkQ'
FILE_URI = 'https://generativelanguage.googleapis.com/v1beta/files/kpmeiyj6rgqy'
STORYBOARD_PATH = r'C:\Users\Admin\.gemini\antigravity\brain\cb03c986-f1d6-4eeb-a60f-5e1af0beb73f\storyboard_aligned.json'

with open(STORYBOARD_PATH, 'r', encoding='utf-8') as f:
    storyboard = json.load(f)

def test_batch1():
    scenes_batch = storyboard[:10]
    scenes_text = "\n".join([f"{s['scene_id']}: {s['narration']}" for s in scenes_batch])
    
    prompt = f"""You are a master audio aligner and subtitle synchronization expert.
Listen to the attached audio file.
Here is a list of scenes with their exact narration text:

{scenes_text}

For each scene listed above, find the exact start time in seconds (float) and end time in seconds (float) when that narration is spoken in the audio.
Return ONLY valid JSON matching this schema:
[
  {{"scene_id": "S001", "start_sec": float, "end_sec": float}},
  ...
]
Do not omit any scenes. Timestamps must be monotonic and strictly match when the speaker begins and ends each sentence."""

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key={API_KEY}"
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "file_data": {
                            "mime_type": "audio/mp3",
                            "file_uri": FILE_URI
                        }
                    },
                    {
                        "text": prompt
                    }
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.0,
            "responseMimeType": "application/json"
        }
    }
    
    print("Calling gemini-3.8-flash for Batch 1 (S001-S010)...")
    res = requests.post(url, json=payload, headers={"Content-Type": "application/json"})
    if res.status_code != 200:
        print("API Error:", res.status_code, res.text)
        return
        
    res_json = res.json()
    candidates = res_json.get("candidates", [])
    if candidates:
        text = candidates[0]["content"]["parts"][0]["text"]
        print("Raw response:")
        print(text[:1000])
        parsed = json.loads(text)
        print(f"Successfully aligned {len(parsed)} scenes!")
        for p in parsed:
            print(p)

if __name__ == '__main__':
    test_batch1()
