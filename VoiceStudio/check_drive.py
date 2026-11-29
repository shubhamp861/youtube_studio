import os
print("Is /content/drive mounted:", os.path.ismount('/content/drive') or os.path.exists('/content/drive/MyDrive'))
if os.path.exists('/content/drive'):
    print("Contents of /content/drive:", os.listdir('/content/drive'))
