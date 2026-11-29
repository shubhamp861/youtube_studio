import os, sys

os.chdir("/content/VoiceStudio")
sys.path.insert(0, "/content/VoiceStudio/backend")

from services.model_acceptance import _registry, accept, status, ensure_engine_accepted

print("=== Accepting Model Licences ===")
reg = _registry()
models = reg.get("models", [])
print(f"Total registry models: {len(models)}")

for m in models:
    repo_id = m["id"]
    try:
        st = status(repo_id)
        if st.get("required") and not st.get("accepted"):
            accept(repo_id, st["fingerprint"])
            print(f"✓ Accepted: {repo_id}")
        else:
            print(f"- Already OK or not required: {repo_id}")
    except Exception as e:
        print(f"✗ Failed {repo_id}: {e}")

try:
    ensure_engine_accepted("omnivoice")
    print("OmniVoice engine licence verified!")
except Exception as e:
    print("OmniVoice licence check failed:", e)
