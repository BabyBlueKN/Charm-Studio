"""TRELLIS.2-4B: picture -> textured GLB. Usage: run_trellis2.py <cut-out RGBA picture> <out.glb>.
Needs either HF_TOKEN from an account Meta has let into facebook/dinov3-vitl16-pretrain-lvd1689m,
or DINOV3_DIR: Meta's own checkpoint converted by convert_dinov3.py.
Its own background remover (BRIA RMBG-2.0: gated, CC BY-NC 4.0) is replaced by a stub, so the
picture must already be cut out (cutout.py, rembg, in the worker's venv): TRELLIS.2 then uses
the picture's own transparency."""
import json, os, sys, time

os.environ["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"
ROOT = "/workspace/charm-image-to-3d/compare/TRELLIS.2"
os.chdir(ROOT)
sys.path.insert(0, ROOT)
import o_voxel
from PIL import Image
import trellis2.pipelines.rembg as rembg
import trellis2.modules.image_feature_extractor as features
from trellis2.pipelines import Trellis2ImageTo3DPipeline


class NoRemover:
    def __init__(self, *args, **kwargs):
        pass

    def to(self, *args, **kwargs):
        return self

    def cpu(self):
        return self

    def __call__(self, image):
        raise RuntimeError("Send a cut-out picture (with transparency)")


rembg.BiRefNet = NoRemover
if os.environ.get("DINOV3_DIR"):  # Meta's checkpoint, converted; not the gated Hugging Face repo
    hub_model = features.DINOv3ViTModel

    class LocalDinoV3:
        @staticmethod
        def from_pretrained(name, *args, **kwargs):
            return hub_model.from_pretrained(os.environ["DINOV3_DIR"], *args, **kwargs)

    features.DINOv3ViTModel = LocalDinoV3


def extract_features(self, image):
    """TRELLIS.2's feature extraction with the names transformers 5 uses (rotary_emb, model.layer);
    the repo's own code uses the transformers 4 names (rope_embeddings, layer)."""
    import torch.nn.functional as F

    model = self.model
    image = image.to(model.embeddings.patch_embeddings.weight.dtype)
    hidden = model.embeddings(image, bool_masked_pos=None)
    position = (model.rotary_emb if hasattr(model, "rotary_emb") else model.rope_embeddings)(image)
    for layer in (model.model.layer if hasattr(model, "model") else model.layer):
        hidden = layer(hidden, position_embeddings=position)
    return F.layer_norm(hidden, hidden.shape[-1:])


features.DinoV3FeatureExtractor.extract_features = extract_features
picture, out = sys.argv[1], sys.argv[2]
image = Image.open(picture)
if image.mode != "RGBA" or image.getchannel("A").getextrema()[0] == 255:
    raise SystemExit("The picture has no transparency: cut it out first")
times = {}
began = time.monotonic()
pipeline = Trellis2ImageTo3DPipeline.from_pretrained("microsoft/TRELLIS.2-4B")
pipeline.cuda()
times["loadSeconds"] = round(time.monotonic() - began, 1)
began = time.monotonic()
mesh = pipeline.run(image)[0]
mesh.simplify(16777216)
times["generateSeconds"] = round(time.monotonic() - began, 1)
began = time.monotonic()
glb = o_voxel.postprocess.to_glb(vertices=mesh.vertices, faces=mesh.faces, attr_volume=mesh.attrs, coords=mesh.coords,
                                 attr_layout=mesh.layout, voxel_size=mesh.voxel_size, aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
                                 decimation_target=300000, texture_size=2048, remesh=True, remesh_band=1, remesh_project=0)
glb.export(out)
times["bakeSeconds"] = round(time.monotonic() - began, 1)
print(json.dumps({"model": "TRELLIS.2-4B", "faces": int(len(glb.faces)), **times}))
