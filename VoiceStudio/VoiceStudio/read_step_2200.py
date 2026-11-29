import json

with open('C:/Users/Admin/.gemini/antigravity/brain/8b0017bf-a222-4845-a68f-b332b1475879/.system_generated/logs/transcript.jsonl', 'r', encoding='utf-8') as f:
    for line in f:
        data = json.loads(line)
        if data.get('step_index') == 2200:
            print("STEP 2200 CONTENT:")
            print(data.get('content'))
            break
