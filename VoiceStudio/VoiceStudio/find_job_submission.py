import json

with open('C:/Users/Admin/.gemini/antigravity/brain/8b0017bf-a222-4845-a68f-b332b1475879/.system_generated/logs/transcript.jsonl', 'r', encoding='utf-8') as f:
    for line in f:
        data = json.loads(line)
        idx = data.get('step_index')
        if idx in [2250, 2255, 2260, 2295, 2300, 2320, 2325]:
            print(f"STEP {idx}:", data.get('content') or data.get('tool_calls'))
