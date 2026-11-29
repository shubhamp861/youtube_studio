import os, subprocess, time

print("Setting up PATH and launching VoiceStudio...")
env = os.environ.copy()
env["PATH"] = f"/root/.bun/bin:/root/.cargo/bin:{env.get('PATH', '')}"
env["OMNIVOICE_DEVICE"] = "cuda"

os.chdir("/content/VoiceStudio")
subprocess.Popen(
    "nohup /root/.bun/bin/bun run dev:web > /content/voicestudio.log 2>&1 &",
    shell=True,
    env=env
)
print("VoiceStudio server launched!")

time.sleep(6)
for i in range(25):
    try:
        import urllib.request, json
        with urllib.request.urlopen("http://localhost:3900/profiles") as resp:
            profiles = json.loads(resp.read().decode())
            print(f"✓ Backend ready with {len(profiles)} profiles!")
            break
    except Exception as e:
        time.sleep(1)
