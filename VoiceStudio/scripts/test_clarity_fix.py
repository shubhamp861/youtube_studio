import os
import sys
import time
import numpy as np
import scipy.io.wavfile as wav
import scipy.signal as signal
import torch

workspace = r"C:\Drive-D\git_repo\VoiceStudio"
os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ["OMNIVOICE_DATA_DIR"] = os.path.join(workspace, ".omnivoice_data")
os.environ["OMNIVOICE_CACHE_DIR"] = os.path.join(workspace, ".omnivoice_cache")
os.environ["HF_HOME"] = os.path.join(workspace, ".hf_home")
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

from omnivoice.models.omnivoice import OmniVoice

def measure_clarity(data, sr):
    if data.ndim > 1:
        data = np.mean(data, axis=1)
    if data.dtype == np.int16:
        audio = data.astype(np.float64) / 32768.0
    else:
        audio = data.astype(np.float64)
    freqs, psd = signal.welch(audio, sr, nperseg=2048)
    def band(f1, f2):
        return np.sum(psd[(freqs >= f1) & (freqs < f2)])
    total = np.sum(psd) + 1e-12
    consonant_pct = band(2000, 5000) / total * 100
    sibilant_pct = band(5000, 10000) / total * 100
    vowel_pct = band(400, 2000) / total * 100
    
    # Silence ratio
    block = int(sr * 0.05)
    blocks = [np.sqrt(np.mean(audio[i:i+block]**2)) for i in range(0, len(audio)-block, block)]
    silent = sum(1 for b in blocks if b < 0.05 * np.max(blocks))
    silence_pct = silent / len(blocks) * 100
    
    return consonant_pct, sibilant_pct, vowel_pct, silence_pct

def main():
    sample_dir = os.path.join(workspace, "sample")
    ref_audio_path = os.path.join(sample_dir, "ref_audio.wav")
    ref_text = "दोस्तों आज हम जिस फिल्म को एक्सप्लेन करने वाले हैं उसका नाम है प्रोमिथियस साल 2012 में रिलीज की गई इस फिल्म की कहानी कहीं से भी ऐसी नहीं है जिसे समझना"
    target_path = os.path.join(sample_dir, "original_voice_clip.wav")

    # Read original ground truth
    sr_orig, orig_data = wav.read(target_path)
    c_orig, s_orig, v_orig, sil_orig = measure_clarity(orig_data, sr_orig)
    print("="*75)
    print("GROUND TRUTH ORIGINAL HUMAN VOICE METRICS:")
    print(f"  Duration: {len(orig_data)/sr_orig:.2f}s | Consonants (2k-5kHz): {c_orig:.2f}% | Sibilants (5k-10kHz): {s_orig:.2f}% | Vowels: {v_orig:.2f}% | Silence: {sil_orig:.1f}%")
    print("="*75)

    print("\nLoading OmniVoice...")
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)

    # Let's test 2 distinct approaches:
    # Approach A: Flowing Romanized phonetic (capturing native plosives & sibilants, connected speech without commas)
    # Approach B: Cleaned Devanagari with duration/speed control
    
    prompt = model.create_voice_clone_prompt(ref_audio=ref_audio_path, ref_text=ref_text)

    # Test 1: Flowing Phonetic Hindi
    # Note: No artificial commas breaking speech, preserving natural cadence of the narrator
    text_phonetic = "Mushkil ho par isme kai aise scenes hain jo ya to confusing hain ya fir hamare saamne aise sawaal khade karte hain jinke jawaab is film me hume nahi milte."
    print(f"\n[Test 1] Generating Flowing Phonetic: {text_phonetic[:60]}...")
    t0 = time.time()
    audios_1 = model.generate(
        text=text_phonetic,
        language="hi",
        voice_clone_prompt=prompt,
        num_step=24,
        guidance_scale=2.0,
        speed=1.05,
    )
    t_gen1 = time.time() - t0
    data_1 = audios_1[0].detach().cpu().squeeze().numpy()
    out1_path = os.path.join(sample_dir, "test_clarity_phonetic.wav")
    int16_1 = (np.clip(data_1, -1.0, 1.0) * 32767).astype(np.int16)
    wav.write(out1_path, model.sampling_rate, int16_1)
    c1, s1, v1, sil1 = measure_clarity(int16_1, model.sampling_rate)
    print(f"  Gen Time: {t_gen1:.1f}s | Dur: {len(int16_1)/model.sampling_rate:.2f}s | Consonants: {c1:.2f}% | Sibilants: {s1:.2f}% | Vowels: {v1:.2f}% | Silence: {sil1:.1f}%")

    print("\n" + "="*75)
    print("COMPARISON SUMMARY:")
    print(f"{'Version':<30} | {'Consonants(2-5k)':<16} | {'Sibilants(5-10k)':<16} | {'Silence%':<8}")
    print(f"{'Original Human Voice':<30} | {c_orig:<16.2f} | {s_orig:<16.2f} | {sil_orig:<8.1f}")
    print(f"{'New Flowing Phonetic':<30} | {c1:<16.2f} | {s1:<16.2f} | {sil1:<8.1f}")
    print("="*75)

if __name__ == "__main__":
    main()
