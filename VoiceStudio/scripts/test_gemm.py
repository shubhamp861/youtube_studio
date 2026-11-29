import os
import sys

workspace = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ["OMP_NUM_THREADS"] = "4"
os.environ["OMP_STACKSIZE"] = "64M"
os.environ["OMNIVOICE_DATA_DIR"] = os.path.join(workspace, ".omnivoice_data")
os.environ["OMNIVOICE_CACHE_DIR"] = os.path.join(workspace, ".omnivoice_cache")
os.environ["HF_HOME"] = os.path.join(workspace, ".hf_home")
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

import torch
torch.set_num_threads(4)
torch.backends.mkldnn.enabled = False

from omnivoice.models.omnivoice import OmniVoice

print("Loading model...")
model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="cpu", dtype=torch.float32)
print("Testing generate with 4 steps...")
audios = model.generate(
    text="परीक्षण परीक्षण",
    language="hi",
    num_step=4,
)
print("Success! Output shape:", audios[0].shape)
