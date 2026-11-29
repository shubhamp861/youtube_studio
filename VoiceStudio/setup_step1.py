import subprocess, sys

def run_cmd(cmd):
    print(f"\n>>> Running: {cmd}", flush=True)
    p = subprocess.Popen(cmd, shell=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for line in p.stdout:
        print(line, end='', flush=True)
    p.wait()
    return p.returncode

print("Checking environment...", flush=True)
run_cmd("curl -LsSf https://astral.sh/uv/install.sh | sh")
run_cmd("curl -fsSL https://bun.sh/install | bash")
run_cmd("which cloudflared || (wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb && dpkg -i cloudflared-linux-amd64.deb)")
