from PIL import Image

def apply_camera(img: Image.Image, t: float, duration: float, 
                 start_zoom: float = 1.0, end_zoom: float = 1.08,
                 focus_point: tuple[int, int] = (960, 540),
                 pan_x: int = 0, pan_y: int = 0) -> Image.Image:
    """
    Applies cinematic Ken Burns zoom and directional tracking pan.
    Outputs a standard 1080p frame (1920x1080).
    """
    w, h = img.size
    prog = max(0.0, min(1.0, t / duration)) if duration > 0 else 0.0
    zoom = start_zoom + (end_zoom - start_zoom) * prog
    
    # Calculate crop box centered on focus_point
    zw = int(w / zoom)
    zh = int(h / zoom)
    
    fx, fy = focus_point
    # Shift focus by tracking pan
    fx += int(pan_x * prog)
    fy += int(pan_y * prog)
    
    zx = int(fx - zw / 2)
    zy = int(fy - zh / 2)
    
    # Clamp inside canvas
    zx = max(0, min(w - zw, zx))
    zy = max(0, min(h - zh, zy))
    
    crop = img.crop((zx, zy, zx + zw, zy + zh))
    return crop.resize((w, h), Image.BICUBIC)
