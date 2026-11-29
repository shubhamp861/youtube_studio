import math
from PIL import Image, ImageDraw
from ..core.kinematics import rotate_around_pivot, ease_in_out
from ..core.camera import apply_camera

def render_lifting_frame(base_img: Image.Image, arm_sprite: Image.Image,
                         pivot: tuple[int, int], sprite_center: tuple[int, int],
                         t: float, duration: float,
                         rep_period: float = 1.66,
                         min_angle: float = -4.0, max_angle: float = 28.0,
                         sweat_source: tuple[int, int] = None,
                         zoom_focus: tuple[int, int] = (960, 540)) -> Image.Image:
    """
    Renders a single frame of lifting repetitions (e.g. bicep curl, raising object):
    - Multi-phase rep cycle: lifting ease-up -> peak squeeze -> lowering ease-down
    - Particle / sweat droplet physics
    - Focused camera zoom
    """
    phase = (t % rep_period) / rep_period
    if phase < 0.42:
        prog = (1.0 - math.cos(math.pi * phase / 0.42)) / 2.0
    elif phase < 0.58:
        prog = 1.0  # Peak hold / squeeze
    else:
        prog = (1.0 + math.cos(math.pi * (phase - 0.58) / 0.42)) / 2.0
    
    angle = min_angle + (max_angle - min_angle) * prog
    rot_arm = rotate_around_pivot(arm_sprite, angle, sprite_center)
    
    frame = base_img.copy()
    px, py = pivot
    sc_x, sc_y = sprite_center
    frame.paste(rot_arm, (px - sc_x, py - sc_y), rot_arm)
    
    # Optional sweat physics
    if sweat_source:
        sx, sy = sweat_source
        drop_y = sy + int((t * 65) % 45)
        d = ImageDraw.Draw(frame)
        d.ellipse([sx - 3, drop_y - 4, sx + 3, drop_y + 4], fill=(130, 205, 255, 255))
    
    # Camera push-in
    frame = apply_camera(frame, t, duration, start_zoom=1.0, end_zoom=1.10, focus_point=zoom_focus)
    return frame
