import os
import sys
import time
import subprocess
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
    silence_pct = (silent / len(blocks) * 100) if blocks else 0.0
    
    return consonant_pct, sibilant_pct, vowel_pct, silence_pct

def convert_to_mp3(wav_path, mp3_path):
    cmd = ["ffmpeg", "-y", "-i", wav_path, "-codec:a", "libmp3lame", "-b:a", "192k", mp3_path]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)

def main():
    sample_dir = os.path.join(workspace, "sample")
    ref_audio_path = os.path.join(sample_dir, "ref_sample2_prompt.wav")
    ref_mp3_path = os.path.join(sample_dir, "ref_sample2_prompt.mp3")
    convert_to_mp3(ref_audio_path, ref_mp3_path)
    
    gt_audio_path = os.path.join(sample_dir, "sample2_groundtruth.wav")
    gt_mp3_path = os.path.join(sample_dir, "sample2_groundtruth.mp3")
    convert_to_mp3(gt_audio_path, gt_mp3_path)
    
    # Ground truth metrics
    sr_gt, gt_data = wav.read(gt_audio_path)
    c_gt, s_gt, v_gt, sil_gt = measure_clarity(gt_data, sr_gt)
    gt_dur = len(gt_data) / sr_gt
    
    sr_ref, ref_data = wav.read(ref_audio_path)
    c_ref, s_ref, v_ref, sil_ref = measure_clarity(ref_data, sr_ref)
    ref_dur = len(ref_data) / sr_ref

    print("=" * 80)
    print(f"GROUND TRUTH AUDIO CLIPS FROM sample_2.mp3:")
    print(f"  Reference Clip: {ref_dur:.2f}s | Consonants: {c_ref:.2f}% | Sibilants: {s_ref:.2f}% | Silence: {sil_ref:.1f}%")
    print(f"  Target Ground Truth: {gt_dur:.2f}s | Consonants: {c_gt:.2f}% | Sibilants: {s_gt:.2f}% | Silence: {sil_gt:.1f}%")
    print("=" * 80)

    print("\nLoading OmniVoice model onto CPU...")
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)

    # Reference transcript
    ref_text = "लोगों ने पकड़ लिया एना लूसिया नामी लड़की ने इन से सच जाना और ये भी पता चला कि असल में ये लोग कोई अदर्स"
    prompt = model.create_voice_clone_prompt(ref_audio=ref_audio_path, ref_text=ref_text)

    test_cases = [
        {
            "name": "sample2_cloned_exact_phonetic",
            "desc": "Exact Sentence (Phonetic Romanized)",
            "text": "Balki Oceanic Flight eight fifteen ke survivors hain magar ye tail section mein the kuch der baad wo",
            "lang": "hi",
            "speed": 1.05,
        },
        {
            "name": "sample2_cloned_exact_devanagari",
            "desc": "Exact Sentence (Devanagari)",
            "text": "बल्कि ओशियानिक फ्लाइट 815 के सर्वाइवर्स हैं मगर ये टेल सेक्शन में थे कुछ देर बाद वो",
            "lang": "hi",
            "speed": 1.05,
        },
        {
            "name": "sample2_cloned_story_phonetic",
            "desc": "New Explainer Narration (Phonetic Romanized)",
            "text": "Island par maujood sabhi log ab samajh chuke the ki unka saamna kisi sadhaaran khatre se nahi balki ek bahut bade rahasya se hai jiska raaz abhi khulna baaki tha.",
            "lang": "hi",
            "speed": 1.05,
        },
        {
            "name": "sample2_cloned_story_devanagari",
            "desc": "New Explainer Narration (Devanagari)",
            "text": "आइलैंड पर मौजूद सभी लोग अब समझ चुके थे कि उनका सामना किसी साधारण खतरे से नहीं बल्कि एक बहुत बड़े रहस्य से है जिसका राज अभी खुलना बाकी था।",
            "lang": "hi",
            "speed": 1.05,
        },
    ]

    results = []

    for tc in test_cases:
        print(f"\nSynthesizing: {tc['desc']}...")
        t0 = time.time()
        audios = model.generate(
            text=tc["text"],
            language=tc["lang"],
            voice_clone_prompt=prompt,
            num_step=24,
            guidance_scale=2.0,
            speed=tc["speed"],
        )
        gen_time = time.time() - t0
        data = audios[0].detach().cpu().squeeze().numpy()
        
        wav_file = os.path.join(sample_dir, f"{tc['name']}.wav")
        mp3_file = os.path.join(sample_dir, f"{tc['name']}.mp3")
        
        int16_arr = (np.clip(data, -1.0, 1.0) * 32767).astype(np.int16)
        wav.write(wav_file, model.sampling_rate, int16_arr)
        convert_to_mp3(wav_file, mp3_file)
        
        c_pct, s_pct, v_pct, sil_pct = measure_clarity(int16_arr, model.sampling_rate)
        dur = len(int16_arr) / model.sampling_rate
        
        print(f"  Done in {gen_time:.1f}s | Dur: {dur:.2f}s | Consonants: {c_pct:.2f}% | Sibilants: {s_pct:.2f}% | Silence: {sil_pct:.1f}%")
        results.append({
            "name": tc["name"],
            "desc": tc["desc"],
            "dur": dur,
            "consonants": c_pct,
            "sibilants": s_pct,
            "vowels": v_pct,
            "silence": sil_pct,
            "gen_time": gen_time,
            "wav": wav_file,
            "mp3": mp3_file,
        })

    print("\n" + "=" * 90)
    print("CLARITY & SPECTRAL COMPARISON REPORT:")
    print(f"{'Audio Source / Synthesis':<42} | {'Dur(s)':<7} | {'Consonants':<11} | {'Sibilants':<11} | {'Silence%':<8}")
    print("-" * 90)
    print(f"{'Original Speaker Reference (sample_2)':<42} | {ref_dur:<7.2f} | {c_ref:<11.2f}% | {s_ref:<11.2f}% | {sil_ref:<8.1f}%")
    print(f"{'Original Speaker Target (Ground Truth)':<42} | {gt_dur:<7.2f} | {c_gt:<11.2f}% | {s_gt:<11.2f}% | {sil_gt:<8.1f}%")
    print("-" * 90)
    for r in results:
        print(f"{r['desc']:<42} | {r['dur']:<7.2f} | {r['consonants']:<11.2f}% | {r['sibilants']:<11.2f}% | {r['silence']:<8.1f}%")
    print("=" * 90)

if __name__ == "__main__":
    main()
