import os
import sys
import numpy as np
import scipy.io.wavfile as wav
import scipy.signal as signal

def analyze_audio(path, name):
    sr, data = wav.read(path)
    if data.ndim > 1:
        data = np.mean(data, axis=1)
    
    # Normalize to -1.0 .. 1.0 float
    if data.dtype == np.int16:
        audio = data.astype(np.float64) / 32768.0
    elif data.dtype == np.int32:
        audio = data.astype(np.float64) / 2147483648.0
    else:
        audio = data.astype(np.float64)

    duration = len(audio) / sr
    rms = np.sqrt(np.mean(audio**2))
    peak = np.max(np.abs(audio))
    crest_factor = 20 * np.log10(peak / (rms + 1e-12))

    # FFT Spectral Analysis
    freqs, psd = signal.welch(audio, sr, nperseg=2048)
    
    def band_energy(f_low, f_high):
        mask = (freqs >= f_low) & (freqs < f_high)
        return np.sum(psd[mask])

    total_energy = np.sum(psd) + 1e-12
    e_sub = band_energy(20, 150) / total_energy * 100
    e_fund = band_energy(150, 400) / total_energy * 100     # fundamental pitch (150-400Hz)
    e_vowel = band_energy(400, 2000) / total_energy * 100    # vowel formants F1, F2
    e_consonant = band_energy(2000, 5000) / total_energy * 100  # crucial consonant clarity band
    e_sibilant = band_energy(5000, 10000) / total_energy * 100 # 's', 'sh', 'f', 't' clarity band

    # Silence / Active Speech Ratio (100ms blocks)
    block_size = int(sr * 0.05) # 50ms
    blocks = [np.sqrt(np.mean(audio[i:i+block_size]**2)) for i in range(0, len(audio)-block_size, block_size)]
    silence_thresh = 0.05 * np.max(blocks)
    silent_blocks = sum(1 for b in blocks if b < silence_thresh)
    silence_ratio = silent_blocks / len(blocks) * 100

    # High frequency / Low frequency ratio (Spectral Tilt / Clarity metric)
    hf_energy = band_energy(2000, 10000)
    lf_energy = band_energy(100, 1000)
    clarity_ratio_db = 10 * np.log10((hf_energy + 1e-12) / (lf_energy + 1e-12))

    return {
        "name": name,
        "path": path,
        "sample_rate": sr,
        "duration": duration,
        "rms": rms,
        "peak": peak,
        "crest_factor_db": crest_factor,
        "silence_ratio_pct": silence_ratio,
        "clarity_ratio_db": clarity_ratio_db,
        "bands_pct": {
            "sub_bass_20_150": e_sub,
            "fundamental_150_400": e_fund,
            "vowels_400_2000": e_vowel,
            "consonants_2k_5k": e_consonant,
            "sibilants_5k_10k": e_sibilant,
        }
    }

def main():
    workspace = r"C:\Drive-D\git_repo\VoiceStudio"
    sample_dir = os.path.join(workspace, "sample")
    
    files = [
        ("Original Human Voice (Target)", os.path.join(sample_dir, "original_voice_clip.wav")),
        ("Generated Hindi (28-step)", os.path.join(sample_dir, "voiceover_hindi_cloned.wav")),
        ("Generated Hinglish (16-step)", os.path.join(sample_dir, "output_clear_hinglish.wav")),
        ("Generated English (20-step)", os.path.join(sample_dir, "voiceover_en_p1.wav")),
    ]

    results = []
    for label, path in files:
        if os.path.exists(path):
            results.append(analyze_audio(path, label))

    print("\n" + "="*85)
    print(f"{'CLIP':<30} | {'DUR(s)':<6} | {'RMS':<6} | {'CREST(dB)':<9} | {'SILENCE%':<8} | {'CLARITY(dB)':<10}")
    print("="*85)
    for r in results:
        print(f"{r['name']:<30} | {r['duration']:<6.2f} | {r['rms']:<6.3f} | {r['crest_factor_db']:<9.1f} | {r['silence_ratio_pct']:<8.1f} | {r['clarity_ratio_db']:<10.2f}")

    print("\n" + "="*85)
    print(f"{'CLIP':<30} | {'150-400Hz(F0)':<13} | {'400-2kHz(Vowels)':<16} | {'2k-5kHz(Consonants)':<18} | {'5k-10kHz(Sibilants)'}")
    print("="*85)
    for r in results:
        b = r["bands_pct"]
        print(f"{r['name']:<30} | {b['fundamental_150_400']:<13.1f}% | {b['vowels_400_2000']:<16.1f}% | {b['consonants_2k_5k']:<18.1f}% | {b['sibilants_5k_10k']:.1f}%")

if __name__ == "__main__":
    main()
