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
logger = logging.getLogger("full_narration")

def safe_save_audio(target, waveform_np, sample_rate):
    arr = np.nan_to_num(waveform_np, nan=0.0, posinf=1.0, neginf=-1.0)
    arr = np.clip(arr, -1.0, 1.0)
    int16_arr = (arr * 32767).astype(np.int16)
    scipy.io.wavfile.write(target, int(sample_rate), int16_arr)
    duration = len(int16_arr) / sample_rate
    logger.info("Saved %d samples (%.2fs) to %s", len(int16_arr), duration, target)
    return duration

CHUNKS = [
    {
        "id": "chunk_1",
        "time": "00:00:10 - 00:00:20",
        "text": "Mushkil ho, par isme kai aise scenes hain jo ya to confusing hain, ya fir humare saamne aise sawaal khade karte hain jinke jawaab is film me hume nahi milte.",
    },
    {
        "id": "chunk_2",
        "time": "00:00:20 - 00:00:35",
        "text": "Jaise ki film ke shuruati scene me, hum ek engineer ko ek planet par khud ko khatam karke jeevan ki shuruat karte hue dekhte hain, par yeh film hume yeh nahi batati ki aakhir usne aisa kiya kyon.",
    },
    {
        "id": "chunk_3",
        "time": "00:00:35 - 00:00:45",
        "text": "Usi tarah LV-223 me, engineers ke yaan ke andar ke kamre me crew members, engineers ke dwara deewar par banayi gayi mural ko dekhte hain, jisme hume nomophobia...",
    },
    {
        "id": "chunk_4",
        "time": "00:01:00 - 00:01:16",
        "text": "Agar engineers ne hi hume banaya, to wo hume khatam kyon karna chahte the? Agar engineers yeh chahte the ki hum LV-223 par kabhi na pahuche, to prithvi ke kai jaghon par jo star maps mile the, woh aakhir kisne chhode the aur kyon?",
    },
    {
        "id": "chunk_5",
        "time": "00:01:16 - 00:01:19",
        "text": "Aise aur bhi sawaal hain, jinke jawaab yeh film hume nahi deti, aaj ke...",
    },
]

def main():
    sample_dir = os.path.join(workspace, "sample")
    ref_audio_path = os.path.join(sample_dir, "ref_audio.wav")
    ref_text = "Dosto aaj hum jis film ko explain karne wale hain uska naam hai Prometheus. Saal 2012 mein release ki gayi is film ki kahani kahin se bhi aisi nahi hai jise samajhna"

    from omnivoice.models.omnivoice import OmniVoice

    logger.info("Loading OmniVoice...")
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)
    sr = model.sampling_rate

    pause_audio = np.zeros(int(sr * 0.35), dtype=np.float32)
    all_chunks = []

    for i, c in enumerate(CHUNKS):
        chunk_file = os.path.join(sample_dir, f"{c['id']}.wav")
        # Check if already generated
        if os.path.exists(chunk_file):
            logger.info("Chunk %s already exists, loading from disk...", c['id'])
            rate, data = scipy.io.wavfile.read(chunk_file)
            audio_np = data.astype(np.float32) / 32767.0
        else:
            logger.info("Generating [%d/%d] (%s): %s", i + 1, len(CHUNKS), c['time'], c['text'])
            t0 = time.time()
            audios = model.generate(
                text=c['text'],
                language="hi",
                ref_audio=ref_audio_path,
                ref_text=ref_text,
                num_step=16,
            )
            logger.info("Chunk generated in %.2fs", time.time() - t0)
            data = audios[0].detach().cpu()
            if data.ndim == 2 and data.shape[0] == 1:
                data = data.squeeze(0)
            audio_np = data.numpy()
            safe_save_audio(chunk_file, audio_np, sr)

        all_chunks.append(audio_np)
        if i < len(CHUNKS) - 1:
            all_chunks.append(pause_audio)

    # Save full cloned narration
    full_audio = np.concatenate(all_chunks)
    full_wav = os.path.join(sample_dir, "narration_cloned_full.wav")
    safe_save_audio(full_wav, full_audio, sr)
    logger.info("Full cloned narration saved: %s", full_wav)

if __name__ == "__main__":
    main()
