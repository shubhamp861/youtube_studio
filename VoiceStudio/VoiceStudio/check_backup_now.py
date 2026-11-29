import os

backup_base = "/content/drive/MyDrive/VoiceStudioBackup"
print("Does VoiceStudioBackup exist in MyDrive:", os.path.exists(backup_base))
if os.path.exists(backup_base):
    print("Contents:", os.listdir(backup_base))
    for sub in ['omnivoice', 'huggingface']:
        p = os.path.join(backup_base, sub)
        if os.path.exists(p):
            print(f"Contents of {sub}:", os.listdir(p)[:10])
else:
    print("Listing MyDrive:")
    print(os.listdir("/content/drive/MyDrive"))
