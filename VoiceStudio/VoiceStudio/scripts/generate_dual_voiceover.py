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
logger = logging.getLogger("dual_voiceover")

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
    ref_text = "दोस्तों आज हम जिस फिल्म को एक्सप्लेन करने वाले हैं उसका नाम है प्रोमिथियस साल 2012 में रिलीज की गई इस फिल्म की कहानी कहीं से भी ऐसी नहीं है जिसे समझना"

    from omnivoice.models.omnivoice import OmniVoice

    logger.info("Loading OmniVoice...")
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)
    sr = model.sampling_rate
    pause_audio = np.zeros(int(sr * 0.30), dtype=np.float32)

    # 1. Hindi Voice-Over (Target sentence given by user)
    hindi_output_wav = os.path.join(sample_dir, "voiceover_hindi_cloned.wav")
    hindi_text = "मुश्किल हो, पर इसमें कई ऐसे सीन्स हैं, जो या तो कन्फ्यूजिंग हैं, या फिर हमारे सामने ऐसे सवाल खड़े करते हैं, जिनके जवाब इस फिल्म में हमें नहीं मिलते।"

    logger.info("--- [1/2] Generating Hindi Voice-Over (num_step=28, language='hi') ---")
    t0 = time.time()
    audios_hi = model.generate(
        text=hindi_text,
        language="hi",
        ref_audio=ref_audio_path,
        ref_text=ref_text,
        num_step=28,
        guidance_scale=2.2,
    )
    logger.info("Hindi voice-over generated in %.2fs", time.time() - t0)
    data_hi = audios_hi[0].detach().cpu()
    if data_hi.ndim == 2 and data_hi.shape[0] == 1:
        data_hi = data_hi.squeeze(0)
    safe_save_audio(hindi_output_wav, data_hi.numpy(), sr)

    # 2. English Voice-Over (Translation given by user)
    english_output_wav = os.path.join(sample_dir, "voiceover_english_cloned.wav")
    english_sentences = [
        "But there is one last, more serious question.",
        "When hundreds of tons of metal, leftover fuel tanks and machine parts reach the floor of this region every year, what effect will it have on marine life there?",
        "Space agencies say the area is so large and so deep that the risk is very small.",
        "But different scientists have differing opinions on this, because the real effect of this debris on the seabed has never been measured in detail.",
        "On top of that, the number of satellites in orbit is growing fast. So in the coming decades, the loneliest place in the world could see the most traffic.",
        "The question is: a place that humans chose because nobody lives there, will it stay this quiet and safe forever?",
    ]

    logger.info("--- [2/2] Generating English Voice-Over (num_step=24, language='en') ---")
    all_en_chunks = []
    for idx, sentence in enumerate(english_sentences, 1):
        logger.info("[EN %d/%d] %s", idx, len(english_sentences), sentence)
        t_start = time.time()
        audios_en = model.generate(
            text=sentence,
            language="en",
            ref_audio=ref_audio_path,
            ref_text=ref_text,
            num_step=24,
            guidance_scale=2.0,
        )
        logger.info("[EN %d/%d] Finished in %.2fs", idx, len(english_sentences), time.time() - t_start)
        data_en = audios_en[0].detach().cpu()
        if data_en.ndim == 2 and data_en.shape[0] == 1:
            data_en = data_en.squeeze(0)
        all_en_chunks.append(data_en.numpy())
        if idx < len(english_sentences):
            all_en_chunks.append(pause_audio)

    combined_en = np.concatenate(all_en_chunks)
    safe_save_audio(english_output_wav, combined_en, sr)
    logger.info("All generations complete!")

if __name__ == "__main__":
    main()
