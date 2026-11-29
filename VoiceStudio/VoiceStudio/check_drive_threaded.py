import os, sys, threading

def try_mount():
    try:
        from google.colab import drive
        drive.mount('/content/drive')
        print("Drive mounted:", os.path.exists("/content/drive/MyDrive"))
    except Exception as e:
        print("Drive mount exception:", e)

t = threading.Thread(target=try_mount, daemon=True)
t.start()
t.join(timeout=5)

if t.is_alive():
    print("TIMEOUT_INTERACTIVE: drive.mount is waiting for Colab browser authorization popup")
    sys.exit(2)
else:
    print("Finished:", os.path.exists("/content/drive/MyDrive"))
