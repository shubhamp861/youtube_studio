import subprocess, json

p = subprocess.run("curl -s http://localhost:3900/profiles", shell=True, capture_output=True, text=True)
print("Profiles count & list:")
try:
    data = json.loads(p.stdout)
    print("Count:", len(data))
    for p in data:
        print(f"ID: {p.get('id')} | Name: {p.get('name')} | Engine: {p.get('engine')} | Ref text: {p.get('ref_text', '')[:40]}")
except Exception as e:
    print("Error parsing:", e, p.stdout[:200])
