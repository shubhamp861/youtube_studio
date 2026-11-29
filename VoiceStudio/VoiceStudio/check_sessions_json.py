import json, os

sessions_path = os.path.expanduser(r"~\.config\colab-cli\sessions.json")
if os.path.exists(sessions_path):
    with open(sessions_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    print("Stored sessions:", json.dumps(data, indent=2))
else:
    print("sessions.json does not exist")
