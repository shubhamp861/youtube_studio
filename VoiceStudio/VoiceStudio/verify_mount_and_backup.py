import os

print("--- Checking Drive Mount ---")
drive_mounted = os.path.ismount('/content/drive') or os.path.exists('/content/drive/MyDrive')
print("Drive mounted:", drive_mounted)

if drive_mounted:
    my_drive = "/content/drive/MyDrive"
    print("MyDrive contents:", os.listdir(my_drive) if os.path.exists(my_drive) else "NOT_FOUND")
    backup_path = "/content/drive/MyDrive/VoiceStudioBackup"
    if os.path.exists(backup_path):
        print("Found VoiceStudioBackup in MyDrive! Contents:")
        print(os.listdir(backup_path))
    else:
        print("VoiceStudioBackup NOT directly in MyDrive. Checking for shortcuts or matches...")
        matches = [f for f in os.listdir(my_drive) if 'voice' in f.lower() or 'backup' in f.lower()]
        print("Matching folders in MyDrive:", matches)
