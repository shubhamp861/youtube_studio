import math
from PIL import Image
import numpy as np
from ..core.kinematics import rotate_around_pivot, breathing_wave
from ..core.camera import apply_camera

def render_atmospheric_frame(base_img: Image.Image, 
                             aura_mask: np.ndarray,
                             lamp_sprite: Image.Image = None,
                             lamp_pivot: tuple[int, int] = (20, 0),
                             lamp_pos: tuple[int, int] = (940, 0),
                             t: float = 0.0, duration: float = 3.0,
                             breathe_freq: float = 0.9,
                             lamp_sway_freq: float = 0.6,
                             lamp_max_angle: float = 3.5) -> Image.Image:
    """
    Renders moody atmospheric animation:
    - Sine-wave breathing glow on aura-masked regions
    - Swinging overhead lamp pendulum
    - Slow cinematic push-in
    """
    aura_factor = breathing_wave(t, freq=breathe_freq, min_val=0.85, max_val=1.20)
    
    frame = base_img.copy()
    if aura_mask is not None:
        f_arr = np.array(frame)
        red_channel = f_arr[:, :, 0].astype(np.float32)
        boosted = np.clip(red_channel * (1.0 + (aura_factor - 1.0) * aura_mask), 0, 255).astype(np.uint8)
        f_arr[:, :, 0] = boosted
        frame = Image.fromarray(f_arr)
    
    if lamp_sprite:
        angle = lamp_max_angle * math.sin(2 * math.pi * lamp_sway_freq * t)
        rot_lamp = rotate_around_pivot(lamp_sprite, angle, lamp_pivot)
        frame.paste(rot_lamp, lamp_pos, rot_lamp)
    
    frame = apply_camera(frame, t, duration, start_zoom=1.0, end_zoom=1.08, focus_point=(960, 540))
    return frame
