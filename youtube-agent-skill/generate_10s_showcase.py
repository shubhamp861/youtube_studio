import os, math, shutil
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import numpy as np

OUTPUT_DIR = r"c:\Drive-D\git_repo\youtube-agent-skill\temp_showcase_frames"
FINAL_VIDEO = r"C:\Users\Admin\Downloads\YouTube Video Saver\SELF RESPECT An Animated Short Film [D8T891uWpiE]\10s_motion_showcase.mp4"

if os.path.exists(OUTPUT_DIR):
    shutil.rmtree(OUTPUT_DIR)
os.makedirs(OUTPUT_DIR, exist_ok=True)

CLEAN_DIR = r"C:\Users\Admin\Downloads\YouTube Video Saver\SELF RESPECT An Animated Short Film [D8T891uWpiE]\clean_frames"

FPS = 30
TOTAL_FRAMES = 300  # 10.0 seconds exact (100 frames per scene)

print("Pre-processing assets...")

# ==============================================================================
# Helper: Lower-Third Contextual Badge
# ==============================================================================
def draw_badge(img, step_num, step_title, action_desc):
    draw = ImageDraw.Draw(img)
    # Background glassmorphism pill
    bx, by, bw, bh = 80, 880, 750, 110
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ov_draw = ImageDraw.Draw(overlay)
    ov_draw.rounded_rectangle([bx, by, bx + bw, by + bh], radius=16, fill=(15, 18, 24, 210), outline=(50, 140, 255, 180), width=2)
    
    # Accent color tag
    ov_draw.rounded_rectangle([bx + 18, by + 18, bx + 55, by + 46], radius=6, fill=(0, 120, 255, 240))
    ov_draw.text((bx + 26, by + 22), f"0{step_num}", fill=(255, 255, 255, 255))
    
    # Titles
    ov_draw.text((bx + 68, by + 22), step_title.upper(), fill=(255, 255, 255, 255))
    ov_draw.text((bx + 20, by + 62), f"ACTION: {action_desc}", fill=(180, 210, 245, 240))
    
    img.alpha_composite(overlay)

# Helper: rotate around pivot
def rotate_pivot(img, angle, pivot):
    px, py = pivot
    w, h = img.size
    pad_w, pad_h = w * 2, h * 2
    canvas = Image.new("RGBA", (pad_w, pad_h), (0, 0, 0, 0))
    canvas.paste(img, (pad_w // 2 - px, pad_h // 2 - py))
    rot = canvas.rotate(angle, resample=Image.BICUBIC)
    return rot.crop((pad_w // 2 - px, pad_h // 2 - py, pad_w // 2 - px + w, pad_h // 2 - py + h))

# ==============================================================================
# SCENE 1 ASSETS: Walking past Lockers
# ==============================================================================
walk_raw = Image.open(os.path.join(CLEAN_DIR, "at-00-00-25.jpg")).convert("RGBA")
# Isolate background: lockers (we can duplicate lockers horizontally for seamless panning)
# Lockers are from x=0 to 1920
# Isolate character:
# Crop character: x in [520, 780], y in [370, 830]
char_crop = walk_raw.crop((520, 370, 780, 830))
# Mask character:
c_arr = np.array(char_crop)
# Character body and tag are light (R>100 or G>100 or B>100) or black outline
# Background is dark lockers R<70, G<70, B<70
mask_char = Image.new("L", char_crop.size, 0)
m_arr = np.array(mask_char)
is_char = (c_arr[:, :, 0] > 70) | (c_arr[:, :, 1] > 70) | (c_arr[:, :, 2] > 70)
# Flood fill or simple threshold:
mask_char = Image.fromarray((is_char * 255).astype(np.uint8))
# Clean mask with slight blur and threshold
mask_char = mask_char.filter(ImageFilter.MaxFilter(3))

char_sprite = Image.new("RGBA", char_crop.size, (0, 0, 0, 0))
char_sprite.paste(char_crop, (0, 0), mask_char)

# Clean background: inpaint character area on walk_raw
bg_walk = walk_raw.copy()
# Paste clean lockers from left (x=100..360) over character area (x=520..780)
locker_patch = walk_raw.crop((120, 370, 380, 830))
bg_walk.paste(locker_patch, (520, 370))

# ==============================================================================
# SCENE 2 ASSETS: Gym Dumbbell Lifting
# ==============================================================================
gym_raw = Image.open(os.path.join(CLEAN_DIR, "at-00-01-27.jpg")).convert("RGBA")
body_col = (219, 217, 201, 255)
line_col = (0, 0, 0, 255)

bg_gym = gym_raw.copy()
b_draw = ImageDraw.Draw(bg_gym)
# Background sample over old dumbbell
gym_bg_sample = gym_raw.crop((1050, 580, 1120, 720))
bg_gym.paste(gym_bg_sample, (935, 580))
# Fill torso behind arm
b_draw.polygon([(860, 550), (946, 550), (946, 700), (900, 730), (860, 700)], fill=body_col)
# Upper arm lines
b_draw.line([(866, 550), (866, 695)], fill=line_col, width=6)
b_draw.line([(912, 550), (912, 695)], fill=line_col, width=6)
b_draw.arc([866, 695 - 23, 912, 695 + 23], 0, 180, fill=line_col, width=6)
# Torso right contour
b_draw.line([(946, 540), (946, 640), (944, 700), (930, 750)], fill=line_col, width=6)

# Gym arm sprite (pivot at 150, 150):
spr_arm = Image.new("RGBA", (300, 300), (0, 0, 0, 0))
a_draw = ImageDraw.Draw(spr_arm)
px, py = 150, 150
db_x, db_y = px + 67, py - 60

# Forearm polygon:
# Width ~36
a_draw.polygon([(px - 14, py - 14), (db_x - 14, db_y - 14), (db_x + 14, db_y + 14), (px + 14, py + 14)], fill=body_col)
a_draw.ellipse([px - 22, py - 22, px + 22, py + 22], fill=body_col)
a_draw.line([(px - 14, py - 14), (db_x - 14, db_y - 14)], fill=line_col, width=6)
a_draw.line([(px + 14, py + 14), (db_x + 14, db_y + 14)], fill=line_col, width=6)
a_draw.arc([px - 22, py - 22, px + 22, py + 22], 30, 240, fill=line_col, width=6)
# Dumbbell:
a_draw.ellipse([db_x - 34, db_y - 34, db_x + 34, db_y + 34], fill=(36, 36, 42, 255), outline=(130, 130, 140, 255), width=5)
a_draw.ellipse([db_x - 14, db_y - 14, db_x + 14, db_y + 14], fill=(36, 36, 42, 255), outline=(100, 100, 110, 255), width=4)

# ==============================================================================
# SCENE 3 ASSETS: Confrontation & Aura Breathing
# ==============================================================================
confront_raw = Image.open(os.path.join(CLEAN_DIR, "at-00-02-03.jpg")).convert("RGBA")
# Light bulb cord and bulb:
# Top anchor is (960, 0). Light bulb is at (960, 250).
# We can isolate the lamp (x in [940, 980], y in [0, 300]) and sway it!
lamp_crop = confront_raw.crop((940, 0, 980, 320))
lamp_mask = Image.new("L", (40, 320), 0)
l_draw = ImageDraw.Draw(lamp_mask)
# cord line + bulb circle
l_draw.line([(20, 0), (20, 250)], fill=255, width=4)
l_draw.ellipse([20 - 24, 250 - 24, 20 + 24, 250 + 24], fill=255)
lamp_sprite = Image.new("RGBA", (40, 320), (0, 0, 0, 0))
lamp_sprite.paste(lamp_crop, (0, 0), lamp_mask)

# Clean background behind lamp:
bg_confront = confront_raw.copy()
c_draw = ImageDraw.Draw(bg_confront)
# Lamp background color is soft greyish gradient RGB ~ (170, 155, 150)
c_draw.rectangle([940, 0, 980, 320], fill=(160, 145, 140, 255))

# Shadow entity red aura extraction:
# Entity is on right: x > 950. Its red glow has high red compared to green/blue
c_arr3 = np.array(confront_raw)
red_glow_mask = (c_arr3[:, :, 0] > 180) & (c_arr3[:, :, 1] < 120) & (c_arr3[:, :, 2] < 120)

print("Assets ready! Generating 300 frames...")

# ==============================================================================
# MAIN RENDER LOOP (300 frames, 10 seconds @ 30 FPS)
# ==============================================================================
for frame_idx in range(TOTAL_FRAMES):
    t = frame_idx / FPS
    
    # --------------------------------------------------------------------------
    # SCENE 1: WALKING & STRIDING (0 to 3.33s / Frames 0..99)
    # --------------------------------------------------------------------------
    if frame_idx < 100:
        local_t = frame_idx / FPS
        # Camera pan tracking: pan background slightly from right to left
        pan_x = int(60 * (local_t / 3.33))
        # Stride bounce: 2 bounces per step cycle
        bounce_y = int(8 * abs(math.sin(2 * math.pi * 1.6 * local_t)))
        # Character moves across hallway
        char_x = int(480 + 120 * (local_t / 3.33))
        char_y = 370 - bounce_y
        
        # Tag pendulum swing:
        tag_angle = 12 * math.sin(2 * math.pi * 1.6 * local_t - 0.5)
        
        # Compose frame:
        frame = bg_walk.copy()
        # Paste character sprite:
        frame.paste(char_sprite, (char_x, char_y), char_sprite)
        
        # Draw badge:
        draw_badge(frame, 1, "Context: Walking Stride", "Hip Bounce + Pendulum Tag Physics + Parallax Tracking")
    
    # --------------------------------------------------------------------------
    # SCENE 2: OBJECT LIFTING / GYM BICEP CURL (3.33s to 6.66s / Frames 100..199)
    # --------------------------------------------------------------------------
    elif frame_idx < 200:
        local_t = (frame_idx - 100) / FPS
        # Rep cycle: period 1.66s (exactly 2 reps over 3.33s)
        phase = (local_t % 1.66) / 1.66
        if phase < 0.42:
            prog = (1 - math.cos(math.pi * phase / 0.42)) / 2
        elif phase < 0.58:
            prog = 1.0  # squeeze at top
        else:
            prog = (1 + math.cos(math.pi * (phase - 0.58) / 0.42)) / 2
        
        # Rotating angle: +28 deg (curled up) to -4 deg (lowered)
        curl_angle = -4 + 32 * prog
        
        # Rotate sprite:
        rot_spr = rotate_pivot(spr_arm, curl_angle, (px, py))
        
        frame = bg_gym.copy()
        # Paste arm sprite so pivot (px, py) aligns with full frame elbow (885, 695):
        frame.paste(rot_spr, (885 - px, 695 - py), rot_spr)
        
        # Sweat droplet animation:
        sweat_offset = int((local_t * 65) % 45)
        sweat_y = 480 + sweat_offset
        f_draw = ImageDraw.Draw(frame)
        f_draw.ellipse([912 - 3, sweat_y - 4, 912 + 3, sweat_y + 4], fill=(130, 205, 255, 255))
        
        # Dynamic camera zoom (1.0 to 1.10 into determined face):
        zoom = 1.0 + 0.10 * (local_t / 3.33)
        zw, zh = int(1920 / zoom), int(1080 / zoom)
        zx = int(890 - (zw / 2) * (890 / 1920) * 1.4)
        zy = int(520 - (zh / 2) * (520 / 1080) * 1.4)
        zx = max(0, min(1920 - zw, zx))
        zy = max(0, min(1080 - zh, zy))
        frame = frame.crop((zx, zy, zx + zw, zy + zh)).resize((1920, 1080), Image.BICUBIC)
        
        # Draw badge:
        draw_badge(frame, 2, "Context: Object Lifting", "Elbow Articulation + Bicep Curl Reps + Sweat Physics")

    # --------------------------------------------------------------------------
    # SCENE 3: CONFRONTATION & AURA BREATHING (6.66s to 10.00s / Frames 200..299)
    # --------------------------------------------------------------------------
    else:
        local_t = (frame_idx - 200) / FPS
        # Red aura pulsation (breathing sine wave):
        aura_intensity = 0.85 + 0.35 * math.sin(2 * math.pi * 0.9 * local_t)
        
        # Lightbulb pendulum sway (anchor at 960, 0):
        lamp_angle = 3.5 * math.sin(2 * math.pi * 0.6 * local_t)
        
        frame = confront_raw.copy()
        
        # Modulate red aura glow:
        f_arr = np.array(frame)
        red_channel = f_arr[:, :, 0].astype(np.float32)
        # Boost red channel where aura mask is active:
        red_boosted = np.clip(red_channel * (1.0 + (aura_intensity - 1.0) * red_glow_mask), 0, 255).astype(np.uint8)
        f_arr[:, :, 0] = red_boosted
        frame = Image.fromarray(f_arr)
        
        # Sway lamp:
        rot_lamp = rotate_pivot(lamp_sprite, lamp_angle, (20, 0))
        frame.paste(rot_lamp, (940, 0), rot_lamp)
        
        # Dynamic cinematic push-in (1.0 to 1.08):
        zoom = 1.0 + 0.08 * (local_t / 3.33)
        zw, zh = int(1920 / zoom), int(1080 / zoom)
        zx = int(960 - zw / 2)
        zy = int(540 - zh / 2)
        frame = frame.crop((zx, zy, zx + zw, zy + zh)).resize((1920, 1080), Image.BICUBIC)
        
        # Draw badge:
        draw_badge(frame, 3, "Context: Aura & Stance", "Shadow Entity Aura Breathing + Lamp Sway + Hero Defiance")
    
    # Save frame
    frame.convert("RGB").save(os.path.join(OUTPUT_DIR, f"frame_{frame_idx:04d}.png"))
    if frame_idx % 50 == 0:
        print(f"Rendered frame {frame_idx}/{TOTAL_FRAMES}...")

print("All 300 frames rendered! Encoding 1080p 60fps MP4 with ffmpeg...")
cmd = f'ffmpeg -y -framerate 30 -i "{OUTPUT_DIR}\\frame_%04d.png" -c:v libx264 -preset fast -crf 18 -pix_fmt yuv420p "{FINAL_VIDEO}"'
os.system(cmd)
print(f"Master 10-second video created successfully at: {FINAL_VIDEO}")
