import os
import sys

# Configure environment before any external imports
workspace = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ["OMNIVOICE_DATA_DIR"] = os.path.join(workspace, ".omnivoice_data")
os.environ["OMNIVOICE_CACHE_DIR"] = os.path.join(workspace, ".omnivoice_cache")
os.environ["HF_HOME"] = os.path.join(workspace, ".hf_home")
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

import logging
import traceback
import numpy as np
import scipy.io.wavfile
import torch

logging.basicConfig(
    stream=sys.stdout,
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    force=True,
)
logger = logging.getLogger("clone_runner")

def safe_save_audio(target, waveform_np, sample_rate):
    arr = np.nan_to_num(waveform_np, nan=0.0, posinf=1.0, neginf=-1.0)
    arr = np.clip(arr, -1.0, 1.0)
    int16_arr = (arr * 32767).astype(np.int16)
    scipy.io.wavfile.write(target, int(sample_rate), int16_arr)
    duration = len(int16_arr) / sample_rate
    logger.info("Saved %d samples (%.2fs) to %s", len(int16_arr), duration, target)
    return duration

def main():
    try:
        sample_dir = os.path.join(workspace, "sample")
        ref_audio_path = os.path.join(sample_dir, "ref_audio.wav")
        ref_text_path = os.path.join(sample_dir, "ref_text.txt")
        output_path = os.path.join(sample_dir, "output_cloned.wav")

        with open(ref_text_path, "r", encoding="utf-8") as f:
            ref_text = f.read().strip()

        sentences = [
            "मुश्किल हो पर इसमें कई ऐसे सींस हैं जो या तो कन्फ्यूजिंग है या फिर हमारे सामने ऐसे सवाल खड़े करते हैं जिनके जवाब इस फिल्म में हमें नहीं मिलते।",
            "जैसे कि फिल्म के शुरुआती सीन में हम एक इंजीनियर को एक प्लेनेट पर खुद को खत्म करके जीवन की शुरुआत करते हुए देखते हैं पर यह फिल्म हमें यह नहीं बताती कि आखिर उसने ऐसा किया क्यों।",
            "उसी तरह एलवी 223 में इंजीनियस के यान के अंदर के कमरे में क्रू मेंबर्स इंजीनियर्स के द्वारा दीवाल पर बनाई गई मराल को देखते हैं जिसमें हमें नोमोफोबिया।",
            "अगर इंजीनियर्स ने ही हमें बनाया तो वो हमें खत्म क्यों करना चाहते थे।",
            "अगर इंजीनियर्स ये चाहते थे कि हम एलवी 223 पर कभी ना पहुंचे तो पृथ्वी के कई जगहों पर जो स्टार मैप्स मिले थे वह आखिर किसने छोड़े थे और क्यों।",
            "ऐसे और भी सवाल हैं जिनके जवाब यह फिल्म हमें नहीं देती आज के।",
        ]

        logger.info("Reference audio: %s", ref_audio_path)
        logger.info("Reference text: %s", ref_text)
        logger.info("Total sentences to synthesize: %d", len(sentences))

        from omnivoice.models.omnivoice import OmniVoice
        from omnivoice.utils.dtype import tts_dtype_name

        device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info("Selected device: %s", device)

        dtype = getattr(torch, tts_dtype_name(device))
        logger.info("Loading OmniVoice model ('k2-fsa/OmniVoice')...")
        model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map=device, dtype=dtype)
        sr = model.sampling_rate

        pause_samples = int(sr * 0.3)  # 300ms pause between sentences
        pause_audio = np.zeros(pause_samples, dtype=np.float32)

        all_audio_chunks = []

        for idx, sentence in enumerate(sentences, 1):
            logger.info("[%d/%d] Synthesizing: %s", idx, len(sentences), sentence)
            audios = model.generate(
                text=sentence,
                language="hi",
                ref_audio=ref_audio_path,
                ref_text=ref_text,
                num_step=16,
            )
            data = audios[0].detach().cpu()
            if data.ndim == 2 and data.shape[0] == 1:
                data = data.squeeze(0)
            chunk_np = data.numpy()

            all_audio_chunks.append(chunk_np)
            if idx < len(sentences):
                all_audio_chunks.append(pause_audio)

            combined_so_far = np.concatenate(all_audio_chunks)
            safe_save_audio(output_path, combined_so_far, sr)

        logger.info("All sentences synthesized! Final output saved to: %s", output_path)

    except Exception as exc:
        logger.error("Synthesis failed with exception: %s", exc)
        traceback.print_exc(file=sys.stdout)
        sys.exit(1)

if __name__ == "__main__":
    main()
