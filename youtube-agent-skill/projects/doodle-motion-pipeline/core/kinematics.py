import math
from PIL import Image

def rotate_around_pivot(img: Image.Image, angle_deg: float, pivot: tuple[int, int]) -> Image.Image:
    """
    Rotates an RGBA image around an arbitrary pivot point (px, py).
    Maintains exact original canvas dimensions and coordinates.
    """
    px, py = pivot
    w, h = img.size
    pad_w, pad_h = w * 2, h * 2
    canvas = Image.new("RGBA", (pad_w, pad_h), (0, 0, 0, 0))
    canvas.paste(img, (pad_w // 2 - px, pad_h // 2 - py))
    rot = canvas.rotate(angle_deg, resample=Image.BICUBIC)
    return rot.crop((pad_w // 2 - px, pad_h // 2 - py, pad_w // 2 - px + w, pad_h // 2 - py + h))

def pendulum_angle(t: float, freq: float = 1.5, max_angle: float = 12.0, phase_offset: float = 0.0) -> float:
    """Returns pendulum sway angle in degrees for hanging props (tags, signs, lamps)."""
    return max_angle * math.sin(2 * math.pi * freq * t + phase_offset)

def walk_bounce_offset(t: float, step_freq: float = 1.6, bounce_height: float = 8.0) -> int:
    """Returns vertical Y pixel offset for natural walking hip/stride bounce (2 peaks per cycle)."""
    return int(bounce_height * abs(math.sin(2 * math.pi * step_freq * t)))

def breathing_wave(t: float, freq: float = 0.8, min_val: float = 0.85, max_val: float = 1.25) -> float:
    """Returns breathing oscillation factor between min_val and max_val."""
    mid = (min_val + max_val) / 2.0
    amp = (max_val - min_val) / 2.0
    return mid + amp * math.sin(2 * math.pi * freq * t)

def ease_in_out(progress: float) -> float:
    """Smooth cosine ease-in-out curve between 0.0 and 1.0."""
    return (1.0 - math.cos(math.pi * max(0.0, min(1.0, progress)))) / 2.0
