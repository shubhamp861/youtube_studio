import os
print("Drive root:", os.listdir('/content/drive'))
for item in os.listdir('/content/drive'):
    p = os.path.join('/content/drive', item)
    if os.path.isdir(p):
        print(f"Subdir {item}:", os.listdir(p)[:5])
