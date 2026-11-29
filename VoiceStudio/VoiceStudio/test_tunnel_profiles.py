import urllib.request, json

url = "https://recommends-money-trends-traveler.trycloudflare.com/api/profiles"
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
try:
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode())
        print(f"Total Profiles: {len(data)}")
        for p in data:
            print(f"  * {p.get('name')} (ID: {p.get('id')})")
except Exception as e:
    print("Error querying tunnel:", e)
