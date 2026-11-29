import urllib.request, json

try:
    with urllib.request.urlopen("http://localhost:3900/api/health") as response:
        print("API Health:", response.read().decode())
except Exception as e:
    print("Health error:", e)

try:
    with urllib.request.urlopen("http://localhost:3900/api/profiles") as response:
        data = json.loads(response.read().decode())
        print(f"Profiles count: {len(data)}")
        for p in data:
            print(f"- {p.get('name')} (ID: {p.get('id')})")
except Exception as e:
    print("Profiles error:", e)
