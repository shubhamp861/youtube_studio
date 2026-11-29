import urllib.request, json, os, base64

def sync_completed_outputs():
    # Query Colab generation status
    status_url = "https://recommends-money-trends-traveler.trycloudflare.com/api/audio/status"
    # Or fetch files via colab_cli / python
    print("Checking local project output folders...")
    for proj in ["Amazone", "arrival", "whale"]:
        pdir = os.path.join("___project", proj, "output")
        os.makedirs(pdir, exist_ok=True)
        files = os.listdir(pdir)
        print(f"  * {proj}/output: {len(files)} files -> {files}")

if __name__ == "__main__":
    sync_completed_outputs()
