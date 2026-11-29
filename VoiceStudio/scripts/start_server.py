import os
import sys

workspace = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data_dir = os.path.join(workspace, ".omnivoice_data")
cache_dir = os.path.join(workspace, ".omnivoice_cache")
hf_home = os.path.join(workspace, ".hf_home")

os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ["OMNIVOICE_DEVICE"] = "cpu"
os.environ["OMNIVOICE_DATA_DIR"] = data_dir
os.environ["OMNIVOICE_CACHE_DIR"] = cache_dir
os.environ["HF_HOME"] = hf_home
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
os.environ["OMNIVOICE_LOOP_STALL_S"] = "0"
os.environ["OMNIVOICE_DIAGNOSTICS_DISABLED"] = "1"
os.environ["OMNIVOICE_ANALYTICS_DISABLED"] = "1"
os.environ["OMNIVOICE_PRELOAD_CAPTURE_ASR"] = "0"
os.environ["OMNIVOICE_PRELOAD_WATERMARK"] = "0"

os.makedirs(data_dir, exist_ok=True)
os.makedirs(cache_dir, exist_ok=True)
os.makedirs(hf_home, exist_ok=True)

backend_dir = os.path.join(workspace, "backend")
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)
if workspace not in sys.path:
    sys.path.insert(0, workspace)

# Disable background diagnostic loop thread that causes access violation on Windows
from core import diagnostic_reports
diagnostic_reports.initialize = lambda: None
diagnostic_reports.status = lambda: {
    'enabled': False,
    'opted_in': False,
    'available': False,
    'prompted': True,
    'externally_managed': False,
    'pending_count': 0,
    'dropped_count': 0,
    'grant_epoch': None,
}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="127.0.0.1", port=3900, log_level="info")
