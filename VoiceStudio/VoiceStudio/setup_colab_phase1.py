import os, sys, subprocess, shutil

print("=== Step 1: Installing uv, bun, cloudflared ===")
os.environ["PATH"] = f"/root/.cargo/bin:/root/.bun/bin:{os.environ['PATH']}"
os.environ["OMNIVOICE_DEVICE"] = "cuda"

subprocess.run("curl -LsSf https://astral.sh/uv/install.sh | sh", shell=True, check=True)
subprocess.run("curl -fsSL https://bun.sh/install | bash", shell=True, check=True)
subprocess.run("wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb && dpkg -i cloudflared-linux-amd64.deb", shell=True)

print("=== Step 2: Cloning VoiceStudio ===")
if not os.path.exists("/content/VoiceStudio"):
    subprocess.run("git clone --depth 1 https://github.com/debpalash/VoiceStudio.git /content/VoiceStudio", shell=True, check=True)

print("=== Step 3: Installing Bun & UV Dependencies ===")
os.chdir("/content/VoiceStudio")
subprocess.run("/root/.bun/bin/bun install", shell=True, check=True)
subprocess.run("/root/.cargo/bin/uv sync --locked", shell=True, check=True)

print("=== Setup Phase 1 Complete ===")
