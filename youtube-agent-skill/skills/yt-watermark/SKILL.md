---
name: yt-watermark
description: >-
  Generate and overlay custom channel watermark badges on videos. Designed
  to cleanly mask AI watermarks (such as NotebookLM or Gemini Notebook) or
  add professional channel branding with zero audio re-encoding loss. Use for
  "watermark this video", "cover the notebook logo", "brand my video", or "add channel watermark".
---

# yt-watermark

Automated channel watermarking and AI watermark masking. Sized and positioned with pixel-perfect resolution scaling (720p, 1080p, 1440p 2K, 4K) while copying audio streams losslessly.

```bash
# Brand a video with default channel watermark ("Untold Foot print")
python3 skills/yt-watermark/watermark.py video.mp4

# Custom channel name or text
python3 skills/yt-watermark/watermark.py video.mp4 --name "Untold Foot print"

# Preview a 10-second snippet before rendering the full film
python3 skills/yt-watermark/watermark.py video.mp4 --preview 15

# Export transparent PNG badges across all resolutions (720p to 4K)
python3 skills/yt-watermark/watermark.py --export-assets --name "Untold Foot print"
```

## Why it exists

1. **Conceals AI Watermarks Cleanly**:
   Videos generated or exported from NotebookLM and Gemini feature a small logo in the lower right corner (`x: ~1153-1266, y: ~678-716` in 720p). `yt-watermark` places an elegant solid black pill/badge with sharp white typography directly over that coordinate zone, replacing the platform logo with your channel identity.

2. **Zero Audio Degradation (`-c:a copy`)**:
   Standard video editors often decode and re-encode the audio track, lowering audio bitrate and introducing generation loss. `yt-watermark` passes the audio stream directly through stream copy (`-c:a copy`), preserving 48,000 Hz broadcast AAC masters 1:1.

3. **Resolution-Aware Geometry**:
   Whether the footage is 720p, 1080p, 1440p (2K), or 4K, badge dimensions and offset coordinates scale proportionally to ensure consistent visual presence without looking oversized or blurry.

---

## Command Options

| Flag | Default | Description |
| --- | --- | --- |
| `video` | *required* | Path to input MP4/MKV/MOV file. |
| `--name`, `--text` | `"Untold Foot print"` | Channel name or badge text. |
| `-o`, `--out` | `<stem>_watermarked.mp4` | Custom output video destination path. |
| `--pos` | `bottom-right` | Position: `bottom-right`, `bottom-left`, `top-right`, `top-left`. |
| `--preview` | `None` | Render only a 10-second preview clip starting at time `SECONDS`. |
| `--crf` | `18` | H.264 visual quality (18 = visually lossless, lower is higher quality). |
| `--preset` | `veryfast` | FFmpeg speed preset (`ultrafast`, `veryfast`, `medium`). |
| `--export-assets` | `False` | Generate resolution-specific PNGs without encoding video. |

---

## Resolution Matrix

| Resolution | Dimensions | Badge Size (W x H) | Coordinates Offset |
| --- | --- | --- | --- |
| **720p** | 1280 x 720 | `172 x 40 px` | `x=main_w-172-6, y=main_h-40-2` |
| **1080p** | 1920 x 1080 | `258 x 60 px` | `x=main_w-258-9, y=main_h-60-3` |
| **1440p (2K)**| 2560 x 1440 | `344 x 80 px` | `x=main_w-344-12, y=main_h-80-4`|
| **4K (UHD)** | 3840 x 2160 | `516 x 120 px` | `x=main_w-516-18, y=main_h-120-6`|
