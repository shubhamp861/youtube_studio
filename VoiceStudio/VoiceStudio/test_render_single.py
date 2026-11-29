import urllib.request, json, time

payload = {
    "chapters": [
        {
            "title": "Test Chapter",
            "spans": [
                {
                    "voice_id": "3d215f86",
                    "text": "Right now, on your wrist or your neck or in a bottle in your bathroom, there is probably a perfume.",
                    "pause_ms_after": 500
                }
            ]
        }
    ],
    "default_voice": "3d215f86",
    "language": "en",
    "format": "mp3",
    "bitrate": "192k"
}

req = urllib.request.Request(
    "http://localhost:3900/longform/render",
    data=json.dumps(payload).encode('utf-8'),
    headers={"Content-Type": "application/json"}
)

print("Sending render request...")
with urllib.request.urlopen(req, timeout=120) as resp:
    for line in resp:
        line_str = line.decode('utf-8').strip()
        if line_str.startswith("data: "):
            try:
                ev = json.loads(line_str[6:])
                print("EVENT:", ev.get("type"), ev.get("progress"), ev.get("output", ""))
            except:
                print("RAW:", line_str)
