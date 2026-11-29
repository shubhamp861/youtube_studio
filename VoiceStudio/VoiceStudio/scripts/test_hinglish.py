import os
import sys

workspace = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ["OMNIVOICE_DATA_DIR"] = os.path.join(workspace, ".omnivoice_data")
os.environ["OMNIVOICE_CACHE_DIR"] = os.path.join(workspace, ".omnivoice_cache")
os.environ["HF_HOME"] = os.path.join(workspace, ".hf_home")
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

import logging
import time
import numpy as np
import scipy.io.wavfile
import torch

logging.basicConfig(
    stream=sys.stdout,
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    force=True,
)
logger = logging.getLogger("hinglish_test")

def safe_save_audio(target, waveform_np, sample_rate):
    arr = np.nan_to_num(waveform_np, nan=0.0, posinf=1.0, neginf=-1.0)
    arr = np.clip(arr, -1.0, 1.0)
    int16_arr = (arr * 32767).astype(np.int16)
    scipy.io.wavfile.write(target, int(sample_rate), int16_arr)
    duration = len(int16_arr) / sample_rate
    logger.info("Saved %d samples (%.2fs) to %s", len(int16_arr), duration, target)
    return duration

def main():
    sample_dir = os.path.join(workspace, "sample")
    ref_audio_path = os.path.join(sample_dir, "ref_audio.wav")
    output_wav = os.path.join(sample_dir, "output_clear_hinglish.wav")

    ref_text = "Dosto aaj hum jis film ko explain karne wale hain uska naam hai Prometheus. Saal 2012 mein release ki gayi is film ki kahani kahin se bhi aisi nahi hai jise samajhna"
    target_text = "Mushkil ho, par isme kai aise scenes hain jo ya to confusing hain, ya fir humare saamne aise sawaal khade karte hain jinke jawaab is film me hume nahi milte."

    logger.info("Reference audio: %s", ref_audio_path)
    logger.info("Reference text: %s", ref_text)
    logger.info("Target text: %s", target_text)

    from omnivoice.models.omnivoice import OmniVoice

    logger.info("Loading OmniVoice...")
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)

    logger.info("Generating with Romanized Hindi (num_step=16)...")
    t0 = time.time()
    audios = model.generate(
        text=target_text,
        language="hi",
        ref_audio=ref_audio_path,
        ref_text=ref_text,
        num_step=16,
    )
    logger.info("Generation completed in %.2fs", time.time() - t0)

    data = audios[0].detach().cpu()
    if data.ndim == 2 and data.shape[0] == 1:
        data = data.squeeze(0)

    safe_save_audio(output_wav, data.numpy(), model.sampling_rate)
    logger.info("Done!")

if __name__ == "__main__":
    main()
