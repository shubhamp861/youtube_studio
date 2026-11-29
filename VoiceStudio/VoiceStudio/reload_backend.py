import subprocess, time, os, urllib.request, json

print("Restarting backend...")
subprocess.run("pkill -f 'bun.*dev' || true", shell=True)
subprocess.run("pkill -f 'uvicorn.*main:app' || true", shell=True)
time.sleep(2)

os.chdir("/content/VoiceStudio")
subprocess.Popen("nohup /root/.bun/bin/bun run dev:web > /content/voicestudio.log 2>&1 &", shell=True)
print("Launched with nohup!")

time.sleep(4)
for _ in range(15):
    try:
        with urllib.request.urlopen("http://localhost:3900/profiles") as resp:
            profiles = json.loads(resp.read().decode())
            print(f"Backend active: {len(profiles)} profiles verified.")
            break
    except Exception as e:
        time.sleep(1)
print("RELOAD_READY")
