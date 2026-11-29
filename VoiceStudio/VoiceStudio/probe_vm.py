import os
import subprocess

print("=== 1. SYSTEM ===")
p = subprocess.run("nvidia-smi --query-gpu=name,memory.total --format=csv,noheader", shell=True, capture_output=True, text=True)
print("GPU:", p.stdout.strip())

print("\n=== 2. DIRECTORIES ===")
print("/content contains:", os.listdir("/content"))
print("Is VoiceStudio present?", os.path.exists("/content/VoiceStudio"))
print("Is Google Drive mounted?", os.path.exists("/content/drive/MyDrive"))

print("\n=== 3. PROCESSES ===")
p = subprocess.run("ps aux | grep -E 'bun|vite|uvicorn|cloudflared' | grep -v grep", shell=True, capture_output=True, text=True)
print("Processes:", p.stdout.strip() if p.stdout.strip() else "None running")
