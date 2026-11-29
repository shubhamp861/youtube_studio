import subprocess, re

def analyze_audio():
    cmd = [
        'ffmpeg', '-i', r'C:\Users\Admin\Downloads\whale\whale.mp3',
        '-af', 'silencedetect=noise=-30dB:d=0.3',
        '-f', 'null', '-'
    ]
    p = subprocess.run(cmd, stderr=subprocess.PIPE, text=True)
    lines = p.stderr.splitlines()
    
    silences = []
    current_start = None
    for line in lines:
        if 'silence_start:' in line:
            m = re.search(r'silence_start:\s*([\d\.]+)', line)
            if m:
                current_start = float(m.group(1))
        elif 'silence_end:' in line:
            m = re.search(r'silence_end:\s*([\d\.]+)\s*\|\s*silence_duration:\s*([\d\.]+)', line)
            if m and current_start is not None:
                silences.append({
                    'start': current_start,
                    'end': float(m.group(1)),
                    'duration': float(m.group(2))
                })
                current_start = None

    print(f"Total silence segments detected: {len(silences)}")
    if silences:
        print(f"First 5 silences: {silences[:5]}")
        print(f"Last 5 silences: {silences[-5:]}")

if __name__ == '__main__':
    analyze_audio()
