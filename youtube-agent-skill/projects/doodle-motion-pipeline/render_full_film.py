import os, math, subprocess, glob, shutil
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

CLEAN_DIR = r"C:\Users\Admin\Downloads\YouTube Video Saver\SELF RESPECT An Animated Short Film [D8T891uWpiE]\clean_frames"
OUTPUT_DIR = r"c:\Drive-D\git_repo\youtube-agent-skill\projects\doodle-motion-pipeline\output"
SCENE_CLIPS_DIR = os.path.join(OUTPUT_DIR, "scene_clips")
os.makedirs(SCENE_CLIPS_DIR, exist_ok=True)

FINAL_OUTPUT = r"C:\Users\Admin\Downloads\YouTube Video Saver\SELF RESPECT An Animated Short Film [D8T891uWpiE]\self_respect_full_motion_1080p.mp4"

FPS = 30

SCENES = [
    (1, "at-00-00-07.jpg", 4.0, "aura_zoom", {"zoom": (1.0, 1.08), "focus": (960, 540), "aura": True}),
    (2, "at-00-00-11.jpg", 4.0, "macro_push", {"zoom": (1.0, 1.12), "focus": (960, 600)}),
    (3, "at-00-00-15.jpg", 6.0, "pan_track", {"pan_x": 80, "zoom": (1.0, 1.05), "focus": (960, 540)}),
    (4, "at-00-00-21.jpg", 4.0, "macro_push", {"zoom": (1.05, 1.15), "focus": (960, 600)}),
    (5, "at-00-00-25.jpg", 6.0, "walk_cycle", {"pan_x": 100, "step_freq": 1.6, "bounce": 8}),
    (6, "at-00-00-31.jpg", 4.0, "macro_push", {"zoom": (1.0, 1.12), "focus": (960, 600)}),
    (7, "at-00-00-35.jpg", 4.0, "pan_track", {"pan_x": -60, "zoom": (1.0, 1.06), "focus": (960, 540)}),
    (8, "at-00-00-39.jpg", 4.0, "focus_shift", {"zoom": (1.0, 1.08), "focus": (1100, 580)}),
    (9, "at-00-00-43.jpg", 4.0, "drop_shudder", {"zoom": (1.0, 1.10), "focus": (960, 540)}),
    (10, "at-00-00-47.jpg", 4.0, "macro_push", {"zoom": (1.05, 1.15), "focus": (960, 600)}),
    (11, "at-00-00-51.jpg", 4.0, "slow_push", {"zoom": (1.0, 1.10), "focus": (960, 540)}),
    (12, "at-00-00-55.jpg", 14.0, "ambient_pulse", {"zoom": (1.0, 1.06), "focus": (960, 540)}),
    (13, "at-00-01-09.jpg", 4.0, "phone_glow", {"zoom": (1.0, 1.12), "focus": (700, 540)}),
    (14, "at-00-01-13.jpg", 4.0, "macro_push", {"zoom": (1.05, 1.18), "focus": (960, 600)}),
    (15, "at-00-01-17.jpg", 6.0, "slow_drift", {"zoom": (1.0, 1.06), "focus": (960, 540)}),
    (16, "at-00-01-23.jpg", 4.0, "macro_push", {"zoom": (1.0, 1.15), "focus": (960, 600)}),
    (17, "at-00-01-27.jpg", 6.0, "gym_curl", {"reps": 3, "rep_dur": 2.0, "zoom": (1.0, 1.10)}),
    (18, "at-00-01-33.jpg", 6.0, "walk_cycle", {"pan_x": 100, "step_freq": 1.6, "bounce": 8}),
    (19, "at-00-01-39.jpg", 4.0, "hero_tilt", {"zoom": (1.0, 1.08), "focus": (960, 500)}),
    (20, "at-00-01-43.jpg", 8.0, "ambient_pulse", {"zoom": (1.0, 1.05), "focus": (960, 540)}),
    (21, "at-00-01-51.jpg", 8.0, "confront_aura", {"aura": True, "zoom": (1.0, 1.08)}),
    (22, "at-00-01-59.jpg", 4.0, "slow_push", {"zoom": (1.0, 1.08), "focus": (960, 540)}),
    (23, "at-00-02-03.jpg", 6.0, "confront_aura", {"aura": True, "lamp": True, "zoom": (1.0, 1.10)}),
    (24, "at-00-02-09.jpg", 4.0, "hero_tilt", {"zoom": (1.02, 1.10), "focus": (960, 500)}),
    (25, "at-00-02-13.jpg", 4.0, "slow_push", {"zoom": (1.0, 1.08), "focus": (960, 540)}),
    (26, "at-00-02-17.jpg", 4.0, "macro_push", {"zoom": (1.05, 1.18), "focus": (960, 600)}),
    (27, "at-00-02-21.jpg", 4.0, "pan_track", {"pan_x": -50, "zoom": (1.0, 1.06), "focus": (960, 540)}),
    (28, "at-00-02-25.jpg", 8.0, "slow_drift", {"zoom": (1.08, 1.0), "focus": (960, 540)})
]

def rotate_pivot(img, angle, pivot):
    px, py = pivot
    w, h = img.size
    pad_w, pad_h = w * 2, h * 2
    canvas = Image.new("RGBA", (pad_w, pad_h), (0, 0, 0, 0))
    canvas.paste(img, (pad_w // 2 - px, pad_h // 2 - py))
    rot = canvas.rotate(angle, resample=Image.BICUBIC)
    return rot.crop((pad_w // 2 - px, pad_h // 2 - py, pad_w // 2 - px + w, pad_h // 2 - py + h))

def render_camera_clip(img_path, duration, zoom_range, focus_pt, pan_x, out_clip):
    """Renders smooth cinematic camera motion for a scene via FFmpeg zoompan filter."""
    z_start, z_end = zoom_range
    total_frames = int(duration * FPS)
    fx, fy = focus_pt
    
    # In zoompan: 'on' is frame number from 0 to total_frames
    # zoom = z_start + (z_end - z_start) * (on / total_frames)
    z_expr = f"{z_start}+({z_end - z_start})*on/{total_frames}"
    # x = (fx - (iw/zoom)/2) + pan_x * on / total_frames
    x_expr = f"({fx}-(iw/zoom)/2)+({pan_x})*on/{total_frames}"
    y_expr = f"({fy}-(ih/zoom)/2)"
    
    cmd = [
        "ffmpeg", "-y", "-loop", "1", "-i", img_path,
        "-vf", f"zoompan=z='{z_expr}':x='{x_expr}':y='{y_expr}':d={total_frames}:s=1920x1080:fps={FPS}",
        "-t", str(duration),
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p",
        out_clip
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)

# ------------------------------------------------------------------------------
# Process all 28 scenes
# ------------------------------------------------------------------------------
clip_files = []

for sc_id, img_name, duration, m_type, m_params in SCENES:
    img_path = os.path.join(CLEAN_DIR, img_name)
    out_clip = os.path.join(SCENE_CLIPS_DIR, f"scene_{sc_id:02d}.mp4")
    clip_files.append(out_clip)
    
    if os.path.exists(out_clip):
        print(f"Scene {sc_id:02d} ({duration}s): Already cached.")
        continue
    
    print(f"Rendering Scene {sc_id:02d} ({duration}s, {m_type})...")
    
    # 1. GYM BICEP CURL ARTICULATION
    if m_type == "gym_curl":
        temp_dir = os.path.join(OUTPUT_DIR, f"temp_sc_{sc_id}")
        os.makedirs(temp_dir, exist_ok=True)
        
        # Assets
        full = Image.open(img_path).convert("RGBA")
        body_col = (219, 217, 201, 255)
        line_col = (0, 0, 0, 255)
        bg = full.copy()
        draw = ImageDraw.Draw(bg)
        bg_sample = full.crop((1050, 580, 1120, 720))
        bg.paste(bg_sample, (935, 580))
        draw.polygon([(860, 550), (946, 550), (946, 700), (900, 730), (860, 700)], fill=body_col)
        draw.line([(866, 550), (866, 695)], fill=line_col, width=6)
        draw.line([(912, 550), (912, 695)], fill=line_col, width=6)
        draw.arc([866, 695 - 23, 912, 695 + 23], 0, 180, fill=line_col, width=6)
        draw.line([(946, 540), (946, 640), (944, 700), (930, 750)], fill=line_col, width=6)
        
        # Arm sprite
        spr_arm = Image.new("RGBA", (300, 300), (0, 0, 0, 0))
        a_draw = ImageDraw.Draw(spr_arm)
        px, py = 150, 150
        db_x, db_y = px + 67, py - 60
        a_draw.polygon([(px - 14, py - 14), (db_x - 14, db_y - 14), (db_x + 14, db_y + 14), (px + 14, py + 14)], fill=body_col)
        a_draw.ellipse([px - 22, py - 22, px + 22, py + 22], fill=body_col)
        a_draw.line([(px - 14, py - 14), (db_x - 14, db_y - 14)], fill=line_col, width=6)
        a_draw.line([(px + 14, py + 14), (db_x + 14, db_y + 14)], fill=line_col, width=6)
        a_draw.arc([px - 22, py - 22, px + 22, py + 22], 30, 240, fill=line_col, width=6)
        a_draw.ellipse([db_x - 34, db_y - 34, db_x + 34, db_y + 34], fill=(36, 36, 42, 255), outline=(130, 130, 140, 255), width=5)
        a_draw.ellipse([db_x - 14, db_y - 14, db_x + 14, db_y + 14], fill=(36, 36, 42, 255), outline=(100, 100, 110, 255), width=4)
        
        total_f = int(duration * FPS)
        for fi in range(total_f):
            t = fi / FPS
            rep_dur = m_params.get("rep_dur", 2.0)
            phase = (t % rep_dur) / rep_dur
            if phase < 0.42:
                prog = (1 - math.cos(math.pi * phase / 0.42)) / 2
            elif phase < 0.58:
                prog = 1.0
            else:
                prog = (1 + math.cos(math.pi * (phase - 0.58) / 0.42)) / 2
            curl_angle = -4 + 32 * prog
            rot_spr = rotate_pivot(spr_arm, curl_angle, (px, py))
            
            f_frame = bg.copy()
            f_frame.paste(rot_spr, (885 - px, 695 - py), rot_spr)
            # Sweat
            sweat_y = 480 + int((t * 65) % 45)
            ImageDraw.Draw(f_frame).ellipse([912 - 3, sweat_y - 4, 912 + 3, sweat_y + 4], fill=(130, 205, 255, 255))
            # Camera zoom
            zoom = 1.0 + 0.10 * (t / duration)
            zw, zh = int(1920 / zoom), int(1080 / zoom)
            zx = int(890 - (zw / 2) * (890 / 1920) * 1.4)
            zy = int(520 - (zh / 2) * (520 / 1080) * 1.4)
            f_frame.crop((zx, zy, zx + zw, zy + zh)).resize((1920, 1080), Image.BICUBIC).save(os.path.join(temp_dir, f"f_{fi:04d}.png"))
        
        cmd = ["ffmpeg", "-y", "-framerate", str(FPS), "-i", f"{temp_dir}\\f_%04d.png", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", out_clip]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        shutil.rmtree(temp_dir)

    # 2. WALKING STRIDE
    elif m_type == "walk_cycle":
        temp_dir = os.path.join(OUTPUT_DIR, f"temp_sc_{sc_id}")
        os.makedirs(temp_dir, exist_ok=True)
        
        walk_raw = Image.open(img_path).convert("RGBA")
        char_crop = walk_raw.crop((520, 370, 780, 830))
        c_arr = np.array(char_crop)
        is_char = (c_arr[:, :, 0] > 70) | (c_arr[:, :, 1] > 70) | (c_arr[:, :, 2] > 70)
        mask_char = Image.fromarray((is_char * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
        char_sprite = Image.new("RGBA", char_crop.size, (0, 0, 0, 0))
        char_sprite.paste(char_crop, (0, 0), mask_char)
        
        bg_walk = walk_raw.copy()
        bg_walk.paste(walk_raw.crop((120, 370, 380, 830)), (520, 370))
        
        total_f = int(duration * FPS)
        for fi in range(total_f):
            t = fi / FPS
            bounce_y = int(8 * abs(math.sin(2 * math.pi * 1.6 * t)))
            char_x = int(480 + 120 * (t / duration))
            char_y = 370 - bounce_y
            f_frame = bg_walk.copy()
            f_frame.paste(char_sprite, (char_x, char_y), char_sprite)
            # Pan tracking
            f_frame.save(os.path.join(temp_dir, f"f_{fi:04d}.png"))
        
        cmd = ["ffmpeg", "-y", "-framerate", str(FPS), "-i", f"{temp_dir}\\f_%04d.png", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", out_clip]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        shutil.rmtree(temp_dir)

    # 3. CONFRONTATION AURA & LAMP SWAY
    elif m_type == "confront_aura":
        temp_dir = os.path.join(OUTPUT_DIR, f"temp_sc_{sc_id}")
        os.makedirs(temp_dir, exist_ok=True)
        
        confront_raw = Image.open(img_path).convert("RGBA")
        lamp_crop = confront_raw.crop((940, 0, 980, 320))
        lamp_mask = Image.new("L", (40, 320), 0)
        l_draw = ImageDraw.Draw(lamp_mask)
        l_draw.line([(20, 0), (20, 250)], fill=255, width=4)
        l_draw.ellipse([20 - 24, 250 - 24, 20 + 24, 250 + 24], fill=255)
        lamp_sprite = Image.new("RGBA", (40, 320), (0, 0, 0, 0))
        lamp_sprite.paste(lamp_crop, (0, 0), lamp_mask)
        
        c_arr3 = np.array(confront_raw)
        red_glow_mask = (c_arr3[:, :, 0] > 180) & (c_arr3[:, :, 1] < 120) & (c_arr3[:, :, 2] < 120)
        
        total_f = int(duration * FPS)
        for fi in range(total_f):
            t = fi / FPS
            aura_factor = 0.85 + 0.35 * math.sin(2 * math.pi * 0.9 * t)
            f_arr = c_arr3.copy()
            red_channel = f_arr[:, :, 0].astype(np.float32)
            f_arr[:, :, 0] = np.clip(red_channel * (1.0 + (aura_factor - 1.0) * red_glow_mask), 0, 255).astype(np.uint8)
            f_frame = Image.fromarray(f_arr)
            
            # Lamp
            if m_params.get("lamp", False):
                rot_lamp = rotate_pivot(lamp_sprite, 3.5 * math.sin(2 * math.pi * 0.6 * t), (20, 0))
                f_frame.paste(rot_lamp, (940, 0), rot_lamp)
            
            # Zoom
            zoom = 1.0 + 0.08 * (t / duration)
            zw, zh = int(1920 / zoom), int(1080 / zoom)
            f_frame.crop((960 - zw // 2, 540 - zh // 2, 960 + zw // 2, 540 + zh // 2)).resize((1920, 1080), Image.BICUBIC).save(os.path.join(temp_dir, f"f_{fi:04d}.png"))
            
        cmd = ["ffmpeg", "-y", "-framerate", str(FPS), "-i", f"{temp_dir}\\f_%04d.png", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", out_clip]
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        shutil.rmtree(temp_dir)

    # 4. PROCEDURAL CAMERA / MACRO / PAN
    else:
        zoom_range = m_params.get("zoom", (1.0, 1.08))
        focus_pt = m_params.get("focus", (960, 540))
        pan_x = m_params.get("pan_x", 0)
        render_camera_clip(img_path, duration, zoom_range, focus_pt, pan_x, out_clip)

# ------------------------------------------------------------------------------
# Concatenate all 28 scene clips
# ------------------------------------------------------------------------------
print("Concatenating all 28 scene clips into master movie...")
concat_list = os.path.join(OUTPUT_DIR, "concat_full.txt")
with open(concat_list, "w", encoding="utf-8") as f:
    for c in clip_files:
        f.write(f"file '{os.path.abspath(c)}'\n")

concat_cmd = [
    "ffmpeg", "-y", "-f", "concat", "-safe", "0",
    "-i", concat_list,
    "-c", "copy",
    FINAL_OUTPUT
]
subprocess.run(concat_cmd, check=True)
print(f"Master full film created successfully at: {FINAL_OUTPUT}")
