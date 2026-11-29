import os
import sys
import time
import numpy as np
import scipy.io.wavfile
import torch

workspace = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ["OMNIVOICE_DATA_DIR"] = os.path.join(workspace, ".omnivoice_data")
os.environ["OMNIVOICE_CACHE_DIR"] = os.path.join(workspace, ".omnivoice_cache")
os.environ["HF_HOME"] = os.path.join(workspace, ".hf_home")
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

import logging
logging.basicConfig(
    stream=sys.stdout,
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    force=True,
)
logger = logging.getLogger("english_gen")

def safe_save_audio(target, waveform_np, sample_rate):
    arr = np.nan_to_num(waveform_np, nan=0.0, posinf=1.0, neginf=-1.0)
    arr = np.clip(arr, -1.0, 1.0)
    int16_arr = (arr * 32767).astype(np.int16)
    scipy.io.wavfile.write(target, int(sample_rate), int16_arr)
    duration = len(int16_arr) / sample_rate
    logger.info("Saved %d samples (%.2fs) to %s", len(int16_arr), duration, target)
    return duration

PARAGRAPHS = [
    {
        "id": "p1",
        "text": "But there is one last, more serious question. When hundreds of tons of metal, leftover fuel tanks and machine parts reach the floor of this region every year, what effect will it have on marine life there? Space agencies say the area is so large and so deep that the risk is very small.",
    },
    {
        "id": "p2",
        "text": "But different scientists have differing opinions on this, because the real effect of this debris on the seabed has never been measured in detail. On top of that, the number of satellites in orbit is growing fast. So in the coming decades, the loneliest place in the world could see the most traffic. The question is: a place that humans chose because nobody lives there, will it stay this quiet and safe forever?",
    },
]

def main():
    sample_dir = os.path.join(workspace, "sample")
    ref_audio_path = os.path.join(sample_dir, "ref_audio.wav")
    ref_text = "दोस्तों आज हम जिस फिल्म को एक्सप्लेन करने वाले हैं उसका नाम है प्रोमिथियस साल 2012 में रिलीज की गई इस फिल्म की कहानी कहीं से भी ऐसी नहीं है जिसे समझना"

    from omnivoice.models.omnivoice import OmniVoice

    logger.info("Loading OmniVoice...")
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)
    sr = model.sampling_rate
    pause_audio = np.zeros(int(sr * 0.40), dtype=np.float32)

    logger.info("Creating reusable voice clone prompt...")
    prompt = model.create_voice_clone_prompt(
        ref_audio=ref_audio_path,
        ref_text=ref_text,
    )

    all_chunks = []
    for i, p in enumerate(PARAGRAPHS, 1):
        p_wav = os.path.join(sample_dir, f"voiceover_en_{p['id']}.wav")
        if os.path.exists(p_wav):
            logger.info("Paragraph %s already exists, loading from disk...", p['id'])
            rate, data = scipy.io.wavfile.read(p_wav)
            chunk_np = data.astype(np.float32) / 32767.0
        else:
            logger.info("Generating [EN Part %d/%d]: %s", i, len(PARAGRAPHS), p['text'][:70] + "...")
            t0 = time.time()
            audios = model.generate(
                text=p['text'],
                language="en",
                voice_clone_prompt=prompt,
                num_step=20,
                guidance_scale=2.0,
            )
            logger.info("Generated in %.2fs", time.time() - t0)
            data = audios[0].detach().cpu()
            if data.ndim == 2 and data.shape[0] == 1:
                data = data.squeeze(0)
            chunk_np = data.numpy()
            safe_save_audio(p_wav, chunk_np, sr)

        all_chunks.append(chunk_np)
        if i < len(PARAGRAPHS):
            all_chunks.append(pause_audio)

    # Combine full English voice-over
    combined_audio = np.concatenate(all_chunks)
    full_wav = os.path.join(sample_dir, "voiceover_english_cloned.wav")
    safe_save_audio(full_wav, combined_audio, sr)
    logger.info("Full English voice-over written to: %s", full_wav)

if __name__ == "__main__":
    main()
