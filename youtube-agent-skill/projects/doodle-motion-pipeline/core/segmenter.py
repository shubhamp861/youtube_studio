from PIL import Image, ImageDraw
import numpy as np

def extract_alpha_sprite(img: Image.Image, mask: Image.Image) -> Image.Image:
    """Extracts a sprite layer with clean transparency from an image and binary mask."""
    sprite = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sprite.paste(img.convert("RGBA"), (0, 0), mask)
    return sprite

def inpaint_area_from_texture(base: Image.Image, target_box: tuple[int, int, int, int], 
                              source_box: tuple[int, int, int, int]) -> Image.Image:
    """Inpaints target_box on base using clean background texture sampled from source_box."""
    res = base.copy()
    src_patch = base.crop(source_box)
    target_w = target_box[2] - target_box[0]
    target_h = target_box[3] - target_box[1]
    resized_patch = src_patch.resize((target_w, target_h), Image.BICUBIC)
    res.paste(resized_patch, (target_box[0], target_box[1]))
    return res
