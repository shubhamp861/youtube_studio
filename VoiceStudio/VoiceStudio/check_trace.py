import subprocess

p = subprocess.run("grep -B 20 -A 5 '3a51324e6e1744b3' /content/voicestudio.log", shell=True, capture_output=True, text=True)
print(p.stdout)
