import math
from PIL import Image, ImageDraw
from ..core.kinematics import rotate_around_pivot, pendulum_angle, walk_bounce_offset
from ..core.camera import apply_camera

def render_walking_frame(base_bg: Image.Image, char_sprite: Image.Image, 
                         t: float, duration: float,
                         start_x: int, end_x: int, base_y: int,
                         step_freq: float = 1.6, bounce_height: float = 8.0,
                         tracking_pan: int = 60) -> Image.Image:
    """
    Renders a single walking frame with:
    - Continuous horizontal travel (start_x -> end_x)
    - Realistic double-peak stride bounce
    - Background camera tracking
    """
    prog = max(0.0, min(1.0, t / duration)) if duration > 0 else 0.0
    char_x = int(start_x + (end_x - start_x) * prog)
    bounce = walk_bounce_offset(t, step_freq=step_freq, bounce_height=bounce_height)
    char_y = base_y - bounce
    
    frame = base_bg.copy()
    frame.paste(char_sprite, (char_x, char_y), char_sprite)
    
    # Camera tracking
    frame = apply_camera(frame, t, duration, start_zoom=1.0, end_zoom=1.0, 
                         focus_point=(960, 540), pan_x=tracking_pan)
    return frame
