import os
from PIL import Image

folder = r"C:\Users\Admin\Downloads\YouTube Video Saver\SELF RESPECT An Animated Short Film [D8T891uWpiE]\screenshots"
files = [os.path.join(folder, f) for f in sorted(os.listdir(folder)) if f.lower().endswith(".jpg")]
print(f"Total screenshots: {len(files)}")
for f in files:
    im = Image.open(f)
    print(f"{os.path.basename(f)}: size={im.size}")
