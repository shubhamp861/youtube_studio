import os
try:
    from google.colab import drive
    drive.mount('/content/drive')
    print("Drive mounted successfully. Contents of /content/drive/MyDrive:")
    print(os.listdir('/content/drive/MyDrive')[:10])
except Exception as e:
    print("Drive mount failed or needs auth:", e)
