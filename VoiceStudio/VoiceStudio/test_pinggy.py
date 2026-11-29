import subprocess, time, re

cmd = "ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -p 443 -R0:localhost:3901 a.pinggy.io"
p = subprocess.Popen(cmd, shell=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

url = None
start = time.time()
while time.time() - start < 10:
    line = p.stdout.readline()
    if not line:
        break
    print("PINGGY OUT:", line.strip())
    m = re.search(r"https://[a-zA-Z0-9-]+\.a\.pinggy\.link", line)
    if m:
        url = m.group(0)
        break

print("Detected Pinggy URL:", url)
p.terminate()
