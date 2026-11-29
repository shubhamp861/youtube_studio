import os
print("Drive mounted:", os.path.exists("/content/drive/MyDrive"))
if os.path.exists("/content/drive/MyDrive/VoiceStudioBackup"):
    print("Backup found! Contents:", os.listdir("/content/drive/MyDrive/VoiceStudioBackup"))
