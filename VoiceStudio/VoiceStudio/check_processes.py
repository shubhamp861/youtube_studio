import subprocess

p = subprocess.run("ps aux | grep -E 'bun|uv|vite|python' | grep -v grep", shell=True, capture_output=True, text=True)
print("Processes:\n", p.stdout.strip())

p_log = subprocess.run("tail -n 30 /content/voicestudio.log", shell=True, capture_output=True, text=True)
print("\nVoiceStudio log:\n", p_log.stdout.strip())
