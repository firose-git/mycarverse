from huggingface_hub import snapshot_download
from pathlib import Path

model_name = "tencent/Hunyuan3D-2.1"
model_folder = Path(r"E:\Hunyuan3D-2.1")

if not Path("E:\\").is_dir():
    raise RuntimeError("The E: drive is not available. Connect it and try again.")

print(f"Downloading {model_name} to {model_folder} ...")
snapshot_download(repo_id=model_name, local_dir=str(model_folder))
print(f"Model files saved in {model_folder}")