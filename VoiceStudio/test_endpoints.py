import urllib.request, json

def test(url):
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req) as resp:
            data = resp.read().decode()
            print(f"SUCCESS {url} -> {data[:120]}")
    except Exception as e:
        print(f"FAILED {url} -> {e}")

test("http://localhost:3900/health")
test("http://localhost:3900/profiles")
test("http://localhost:3901/api/profiles")
