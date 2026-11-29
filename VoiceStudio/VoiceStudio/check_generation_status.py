import os, subprocess

print("=== RECENT BACKEND LOGS ===")
p_log = subprocess.run("tail -n 80 /content/voicestudio.log", shell=True, capture_output=True, text=True)
print(p_log.stdout.strip())

print("\n=== GPU UTILIZATION ===")
p_gpu = subprocess.run("nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.free --format=csv,noheader", shell=True, capture_output=True, text=True)
print(p_gpu.stdout.strip())

print("\n=== GENERATED AUDIO OUTPUTS ===")
p_out = subprocess.run("ls -lht /root/.omnivoice/outputs/ 2>/dev/null | head -n 10", shell=True, capture_output=True, text=True)
print(p_out.stdout.strip())
