import os, subprocess, time

print("Starting bun run dev:web...")
env = os.environ.copy()
env["PATH"] = f"/root/.cargo/bin:/root/.bun/bin:{env.get('PATH', '')}"
env["OMNIVOICE_DEVICE"] = "cuda"

with open("/content/voicestudio.log", "w", encoding="utf-8") as f:
    p = subprocess.Popen(
        ["bun", "run", "dev:web"],
        cwd="/content/VoiceStudio",
        env=env,
        stdout=f,
        stderr=subprocess.STDOUT,
        preexec_fn=os.setpgrp
    )
print("Started with PID:", p.pid)

for i in range(25):
    time.sleep(2)
    p_be = subprocess.run("curl -s http://localhost:3900/health", shell=True, capture_output=True, text=True)
    p_fe = subprocess.run("curl -s -I http://localhost:3901/", shell=True, capture_output=True, text=True)
    be_ok = "cuda" in p_be.stdout or "ok" in p_be.stdout
    fe_ok = "200" in p_fe.stdout
    if be_ok and fe_ok:
        print(f"Health verified at {(i+1)*2}s!")
        print("Backend:", p_be.stdout.strip())
        break
    print(f"[{(i+1)*2}s] Backend: {be_ok}, Frontend: {fe_ok}")
