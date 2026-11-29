import os, subprocess
from PIL import Image

class DoodleMotionEngine:
    """
    Central orchestrator for the 2D Doodle Motion Pipeline.
    Assembles animated frames and compiles 1080p 60fps MP4 video via FFmpeg.
    """
    def __init__(self, fps: int = 30):
        self.fps = fps

    def encode_video(self, frame_pattern: str, output_mp4: str, crf: int = 18):
        """Encodes rendered PNG sequence into clean H.264 MP4."""
        os.makedirs(os.path.dirname(os.path.abspath(output_mp4)), exist_ok=True)
        cmd = [
            "ffmpeg", "-y",
            "-framerate", str(self.fps),
            "-i", frame_pattern,
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", str(crf),
            "-pix_fmt", "yuv420p",
            output_mp4
        ]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"FFmpeg encoding failed: {res.stderr}")
        return output_mp4
