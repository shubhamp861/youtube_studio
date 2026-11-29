import subprocess, shutil, os

print("PATH:", os.environ.get("PATH"))
print("which uv:", shutil.which("uv"))
res = subprocess.run("find /root -name uv 2>/dev/null", shell=True, capture_output=True, text=True)
print("find /root -name uv:", res.stdout.strip())
res = subprocess.run("find /usr -name uv 2>/dev/null", shell=True, capture_output=True, text=True)
print("find /usr -name uv:", res.stdout.strip())

# Also check if VoiceStudioBackup is now visible in MyDrive!
backup_path = "/content/drive/MyDrive/VoiceStudioBackup"
print("Does VoiceStudioBackup exist in MyDrive:", os.path.exists(backup_path))
if os.path.exists(backup_path):
    print("Contents:", os.listdir(backup_path))
