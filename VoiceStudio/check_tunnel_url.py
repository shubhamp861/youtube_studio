import re

with open("/content/tunnel.log", "r") as f:
    text = f.read()

urls = re.findall(r'https://[a-zA-Z0-9-]+\.trycloudflare\.com', text)
print("Found tunnel URLs:", list(set(urls)))

conns = [line for line in text.splitlines() if "Registered tunnel connection" in line or "Connection" in line]
print("Recent connection events:")
for c in conns[-5:]:
    print(c)
