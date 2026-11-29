import os
import sys

workspace = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ["OMP_NUM_THREADS"] = "4"
os.environ["OMP_STACKSIZE"] = "64M"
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

torch.set_num_threads(4)
torch.backends.mkldnn.enabled = False

logging.basicConfig(
    stream=sys.stdout,
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    force=True,
)
logger = logging.getLogger("clear_cloner")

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
    output_wav = os.path.join(sample_dir, "output_clear.wav")

    with open(ref_text_path, "r", encoding="utf-8") as f:
        ref_text = f.read().strip()

    # Clear, well-punctuated Hindi sentence so phonemes and clause transitions are sharp
    target_text = "मुश्किल हो, पर इसमें कई ऐसे सीन्स हैं, जो या तो कन्फ्यूजिंग हैं, या फिर हमारे सामने ऐसे सवाल खड़े करते हैं, जिनके जवाब इस फिल्म में हमें नहीं मिलते."

    logger.info("Reference audio: %s", ref_audio_path)
    logger.info("Reference text: %s", ref_text)
    logger.info("Target text: %s", target_text)

    from omnivoice.models.omnivoice import OmniVoice

    logger.info("Loading OmniVoice...")
    t0 = time.time()
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)
    logger.info("Model loaded in %.2fs", time.time() - t0)

    logger.info("Generating high-clarity speech (num_step=32, guidance_scale=2.5, speed=0.95)...")
    t1 = time.time()
    audios = model.generate(
        text=target_text,
        language="hi",
        ref_audio=ref_audio_path,
        ref_text=ref_text,
        num_step=32,
        guidance_scale=2.5,
        speed=0.95,
        denoise=True,
    )
    logger.info("Generation finished in %.2fs", time.time() - t1)

    data = audios[0].detach().cpu()
    if data.ndim == 2 and data.shape[0] == 1:
        data = data.squeeze(0)

    safe_save_audio(output_wav, data.numpy(), model.sampling_rate)
    logger.info("High-clarity generation completed successfully!")

if __name__ == "__main__":
    main()
