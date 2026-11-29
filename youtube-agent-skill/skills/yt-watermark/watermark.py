#!/usr/bin/env python3
"""
yt-watermark: Generate and overlay custom channel watermark badges on videos.
Designed specifically to brand videos and conceal AI watermarks (like NotebookLM / Gemini Notebook)
with pixel-perfect resolution scaling and zero audio re-encoding loss.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    Image = None
    ImageDraw = None
    ImageFont = None


def find_system_font():
    """Locate a bold sans-serif font across Windows, macOS, and Linux."""
    candidates = [
        # Windows
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\calibrib.ttf",
        # macOS
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/Library/Fonts/Arial Bold.ttf",
        # Linux
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            return path
    return None


def probe_video(video_path):
    """Use ffprobe to inspect video width, height, and duration."""
    cmd = [
        "ffprobe",
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=width,height,duration",
        "-of", "json",
        str(video_path),
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=True)
        data = json.loads(res.stdout)
        stream = data["streams"][0]
        return int(stream["width"]), int(stream["height"]), float(stream.get("duration", 0))
    except Exception as e:
        sys.exit(f"Error probing video {video_path}: {e}")


def generate_badge_image(text, target_width, target_height, font_path=None, bg_color=(0, 0, 0, 255), text_color=(255, 255, 255, 255)):
    """Render a clean, anti-aliased text-only badge at 4x master resolution then downsample."""
    if Image is None:
        sys.exit("Error: Pillow is required to generate watermarks. Install with: pip install pillow")

    # Render at 4x supersampling for ultra-crisp edges
    w_4x = target_width * 4
    h_4x = target_height * 4

    font_file = font_path or find_system_font()
    font_size = int(h_4x * 0.38)
    try:
        font = ImageFont.truetype(font_file, font_size) if font_file else ImageFont.load_default()
    except Exception:
        font = ImageFont.load_default()

    bbox = font.getbbox(text)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]

    # Adjust text size if text overflows 4x width with padding
    max_text_w = w_4x - 60
    if tw > max_text_w and max_text_w > 0:
        scale_factor = max_text_w / tw
        font_size = max(12, int(font_size * scale_factor))
        font = ImageFont.truetype(font_file, font_size) if font_file else ImageFont.load_default()
        bbox = font.getbbox(text)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]

    img_4x = Image.new("RGBA", (w_4x, h_4x), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img_4x)

    # Soft rounded rectangle with radius proportional to height
    radius = max(8, int(h_4x * 0.18))
    draw.rounded_rectangle([0, 0, w_4x - 1, h_4x - 1], radius=radius, fill=bg_color)

    # Center text
    tx = (w_4x - tw) // 2 - bbox[0]
    ty = (h_4x - th) // 2 - bbox[1]
    draw.text((tx, ty), text, fill=text_color, font=font)

    # Downsample with Lanczos anti-aliasing
    return img_4x.resize((target_width, target_height), Image.Resampling.LANCZOS)


def calculate_badge_specs(video_w, video_h, position="bottom-right"):
    """
    Compute optimal badge dimensions and overlay coordinates based on video resolution.
    Specifically calibrated to mask NotebookLM / Gemini watermarks at bottom-right.
    """
    # 720p baseline: 172x40 at x=main_w-172-6, y=main_h-40-2
    scale = video_h / 720.0
    bw = int(round(172 * scale))
    bh = int(round(40 * scale))

    if position == "bottom-right":
        margin_x = int(round(6 * scale))
        margin_y = int(round(2 * scale))
        overlay_expr = f"main_w-overlay_w-{margin_x}:main_h-overlay_h-{margin_y}"
    elif position == "bottom-left":
        margin = int(round(12 * scale))
        overlay_expr = f"{margin}:main_h-overlay_h-{margin}"
    elif position == "top-right":
        margin = int(round(12 * scale))
        overlay_expr = f"main_w-overlay_w-{margin}:{margin}"
    elif position == "top-left":
        margin = int(round(12 * scale))
        overlay_expr = f"{margin}:{margin}"
    else:
        overlay_expr = "main_w-overlay_w-10:main_h-overlay_h-10"

    return bw, bh, overlay_expr


def apply_watermark(video_path, text, output_path=None, position="bottom-right", preview_time=None, crf=18, preset="veryfast"):
    """Run FFmpeg overlay pipeline preserving audio stream 1:1."""
    video_p = Path(video_path).resolve()
    if not video_p.exists():
        sys.exit(f"Error: Video file not found: {video_p}")

    vw, vh, dur = probe_video(video_p)
    bw, bh, overlay_expr = calculate_badge_specs(vw, vh, position)

    # Create temporary watermark image
    temp_dir = video_p.parent / ".temp_watermark"
    temp_dir.mkdir(exist_ok=True)
    wm_path = temp_dir / f"watermark_{bw}x{bh}.png"

    badge_img = generate_badge_image(text, bw, bh)
    badge_img.save(wm_path)

    if output_path is None:
        suffix = "_preview.mp4" if preview_time is not None else "_watermarked.mp4"
        output_p = video_p.parent / f"{video_p.stem}{suffix}"
    else:
        output_p = Path(output_path).resolve()

    output_p.parent.mkdir(parents=True, exist_ok=True)

    cmd = ["ffmpeg", "-y"]
    if preview_time is not None:
        cmd.extend(["-ss", str(preview_time), "-t", "10"])

    cmd.extend([
        "-i", str(video_p),
        "-i", str(wm_path),
        "-filter_complex", f"[0:v][1:v]overlay={overlay_expr}[v]",
        "-map", "[v]",
        "-map", "0:a:0?",
        "-c:v", "libx264",
        "-preset", str(preset),
        "-crf", str(crf),
        "-c:a", "copy",
        str(output_p),
    ])

    print(f"Applying watermark: '{text}' ({bw}x{bh}) to {video_p.name} ({vw}x{vh})")
    print(f"Output target: {output_p}")

    try:
        subprocess.run(cmd, check=True)
        print(f"Success! Watermarked file created: {output_p} ({os.path.getsize(output_p):,} bytes)")
    finally:
        # Cleanup temp directory
        shutil.rmtree(temp_dir, ignore_errors=True)

    return output_p


def main():
    parser = argparse.ArgumentParser(
        description="yt-watermark: Generate and overlay channel watermark badges on videos."
    )
    parser.add_argument("video", nargs="?", help="Path to input video file")
    parser.add_argument(
        "--name", "--text",
        dest="text",
        default="Untold Foot print",
        help="Watermark text (default: 'Untold Foot print')",
    )
    parser.add_argument("-o", "--out", dest="output", help="Output video path")
    parser.add_argument(
        "--pos",
        choices=["bottom-right", "bottom-left", "top-right", "top-left"],
        default="bottom-right",
        help="Watermark position (default: bottom-right, masks NotebookLM logo)",
    )
    parser.add_argument(
        "--preview",
        type=float,
        metavar="SECONDS",
        help="Render only a 10s preview snippet starting at SECONDS",
    )
    parser.add_argument("--crf", type=int, default=18, help="H.264 CRF quality (default: 18)")
    parser.add_argument("--preset", default="veryfast", help="FFmpeg speed preset (default: veryfast)")
    parser.add_argument(
        "--export-assets",
        action="store_true",
        help="Generate transparent PNG watermark assets across 720p, 1080p, 1440p, and 4K without encoding video",
    )
    parser.add_argument("--export-dir", default="./assets", help="Directory for exported PNG assets")

    args = parser.parse_args()

    if args.export_assets:
        out_dir = Path(args.export_dir)
        out_dir.mkdir(parents=True, exist_ok=True)
        resolutions = {
            "720p": (172, 40),
            "1080p": (258, 60),
            "1440p": (344, 80),
            "4k": (516, 120),
        }
        for res_name, (w, h) in resolutions.items():
            img = generate_badge_image(args.text, w, h)
            p = out_dir / f"watermark_{res_name}.png"
            img.save(p)
            print(f"Exported: {p} ({w}x{h})")
        print("Done exporting watermark assets!")
        return

    if not args.video:
        parser.print_help()
        sys.exit("\nError: Please provide a video file path or use --export-assets.")

    apply_watermark(
        video_path=args.video,
        text=args.text,
        output_path=args.output,
        position=args.pos,
        preview_time=args.preview,
        crf=args.crf,
        preset=args.preset,
    )


if __name__ == "__main__":
    main()
