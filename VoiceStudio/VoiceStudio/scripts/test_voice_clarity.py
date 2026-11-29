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
logger = logging.getLogger("clarity_gen")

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
    ref_text_path = os.path.join(sample_dir, "ref_text.txt")
    output_wav = os.path.join(sample_dir, "output_clear_v1.wav")

    with open(ref_text_path, "r", encoding="utf-8") as f:
        ref_text = f.read().strip()

    # Short, clear first sentence
    target_text = "मुश्किल हो, पर इसमें कई ऐसे सीन्स हैं, जो या तो कन्फ्यूजिंग हैं."

    logger.info("Reference audio: %s", ref_audio_path)
    logger.info("Reference text: %s", ref_text[:80])
    logger.info("Target text: %s", target_text)

    from omnivoice.models.omnivoice import OmniVoice

    logger.info("Loading OmniVoice model...")
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)

    logger.info("Generating speech with num_step=24, guidance_scale=2.2, speed=0.92...")
    t0 = time.time()
    audios = model.generate(
        text=target_text,
        language="hi",
        ref_audio=ref_audio_path,
        ref_text=ref_text,
        num_step=24,
        guidance_scale=2.2,
        speed=0.92,
    )
    logger.info("Generation completed in %.2fs", time.time() - t0)

    data = audios[0].detach().cpu()
    if data.ndim == 2 and data.shape[0] == 1:
        data = data.squeeze(0)

    safe_save_audio(output_wav, data.numpy(), model.sampling_rate)

if __name__ == "__main__":
    main()
