#!/bin/bash
set -e

echo "🚀 Starting VoiceStudio setup on Tesla T4..."

# 1. Install system tools
curl -LsSf https://astral.sh/uv/install.sh | sh
curl -fsSL https://bun.sh/install | bash
wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
dpkg -i cloudflared-linux-amd64.deb > /dev/null 2>&1
rm -f cloudflared-linux-amd64.deb

export PATH="/root/.cargo/bin:/root/.bun/bin:$PATH"
export OMNIVOICE_DEVICE="cuda"

# 2. Clone VoiceStudio
cd /content
if [ ! -d "VoiceStudio" ]; then
    git clone https://github.com/debpalash/VoiceStudio.git
fi
cd /content/VoiceStudio

# 3. Install dependencies
echo "📦 Installing bun and uv dependencies..."
bun install
uv sync --locked

# 4. Apply all security, origin, and CORS patches
echo "🔧 Applying security and tunnel patches..."
sed -i 's/return host in _LOOPBACK_HOSTS/return True/' backend/core/auth.py
sed -i 's/def origin_allowed(connection) -> bool:/def origin_allowed(connection) -> bool:\n    return True/' backend/core/csrf.py
sed -i 's/def is_cross_site(connection) -> bool:/def is_cross_site(connection) -> bool:\n    return False/' backend/core/browser_guard.py
sed -i 's/def host_allowed(host_header: str | None) -> bool:/def host_allowed(host_header: str | None) -> bool:\n    return True/' backend/core/browser_guard.py
sed -i 's/allow_origins=_allowed,/allow_origin_regex=r".*",/' backend/main.py
sed -i 's/strictPort: true,/strictPort: true,\n    allowedHosts: true,/' electron/vite.web.config.ts

python3 -c "import re; p='electron/src/renderer/index.html'; s=open(p).read(); open(p,'w').write(re.sub(r'<meta[^>]*Content-Security-Policy[^>]*>', '', s, flags=re.DOTALL))"

# 5. Start Cloudflare Tunnel in background
echo "🌐 Starting Cloudflare Tunnel..."
pkill -9 -f "cloudflared" || true
rm -f /content/tunnel.log
cloudflared tunnel --url http://localhost:3901 --logfile /content/tunnel.log > /dev/null 2>&1 &

# Wait for tunnel URL
for i in {1..30}; do
    sleep 1
    if [ -f /content/tunnel.log ]; then
        URL=$(grep -o 'https://[a-zA-Z0-9-]*\.trycloudflare\.com' /content/tunnel.log | head -n 1)
        if [ ! -z "$URL" ]; then
            echo "=========================================================="
            echo "PUBLIC_URL_READY: $URL"
            echo "=========================================================="
            break
        fi
    fi
done

# 6. Start server
echo "🚀 Starting VoiceStudio dev:web..."
exec bun run dev:web
