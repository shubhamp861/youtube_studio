import os

try:
    from google.colab import drive
    drive.mount('/content/drive')
    print("Mounted successfully:", os.path.exists("/content/drive/MyDrive"))
except Exception as e:
    print("Drive mount exception:", e)
