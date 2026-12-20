"""Picture to coloured 3D model with Hunyuan3D-2 (Tencent Hunyuan 3D 2.0 Community Licence).

The models are loaded once per process and kept on the GPU. One picture at a time.
The result is a GLB in metres, Y up, standing on y = 0, centred, scaled to the asked height,
so Charm Studio opens it at its real size (GLB units are metres there too).

Nothing here is bundled with Charm Studio: the Hunyuan3D-2 code and weights are fetched on the
GPU machine at a pinned revision (see start.sh), under their own licence, which excludes the
European Union, the United Kingdom and South Korea.
"""
from __future__ import annotations

import io
import os
import threading
import time

MODEL = "tencent/Hunyuan3D-2"
# "best": the full shape model (50 steps) and the full paint model; "fast": the distilled turbo
# models (5 steps). Measured on an A40, 2026-12-20: see docs/research/IMAGE_TO_3D.md.
QUALITY = {
    "fast": {"shape": "hunyuan3d-dit-v2-0-turbo", "paint": "hunyuan3d-paint-v2-0-turbo", "steps": 5, "detail": 256, "faces": 60000},
    "best": {"shape": "hunyuan3d-dit-v2-0", "paint": "hunyuan3d-paint-v2-0", "steps": 50, "detail": 384, "faces": 150000},
}
DEFAULT_QUALITY = os.environ.get("CHARM_QUALITY", "best")
CODE_REVISION = os.environ.get("CHARM_HUNYUAN_REV", "f8db63096c8282cb27354314d896feba5ba6ff8a")

MAX_PICTURE_BYTES = 15_000_000
MAX_PICTURE_SIDE = 4096


class PictureError(ValueError):
    """The picture cannot be used; the message is safe to show."""


def check_options(options: dict) -> dict:
    """Bounded, typed options. Unknown keys are refused so a typo is not silently ignored."""
    allowed = {"heightMm", "texture", "seed", "faces", "detail", "quality"}
    unknown = set(options) - allowed
    if unknown:
        raise PictureError("Unknown option: " + ", ".join(sorted(unknown)))
    height = float(options.get("heightMm", 60))
    if not 5 <= height <= 500:
        raise PictureError("heightMm must be 5 to 500")
    quality = options.get("quality", DEFAULT_QUALITY)
    if quality not in QUALITY:
        raise PictureError("quality must be fast or best")
    preset = QUALITY[quality]
    faces = int(options.get("faces", preset["faces"]))
    if not 5000 <= faces <= 300000:
        raise PictureError("faces must be 5000 to 300000")
    detail = int(options.get("detail", preset["detail"]))
    if detail not in (128, 192, 256, 320, 384):
        raise PictureError("detail must be 128, 192, 256, 320 or 384")
    seed = int(options.get("seed", 1234))
    if not 0 <= seed < 2**31:
        raise PictureError("seed must be 0 to 2^31")
    return {"heightMm": height, "texture": bool(options.get("texture", True)), "seed": seed, "faces": faces, "detail": detail,
            "quality": quality, "steps": preset["steps"]}


def open_picture(data: bytes):
    """Decodes a PNG, JPEG or WebP picture with bounded size; returns an RGBA PIL image."""
    from PIL import Image

    if not data or len(data) > MAX_PICTURE_BYTES:
        raise PictureError("The picture must be 1 byte to 15 MB")
    Image.MAX_IMAGE_PIXELS = MAX_PICTURE_SIDE * MAX_PICTURE_SIDE
    try:
        picture = Image.open(io.BytesIO(data))
        if picture.format not in ("PNG", "JPEG", "WEBP"):
            raise PictureError("Send a PNG, JPEG or WebP picture")
        if max(picture.size) > MAX_PICTURE_SIDE:
            raise PictureError("The picture is larger than 4096 pixels")
        picture.load()
    except PictureError:
        raise
    except Exception as error:  # noqa: BLE001 - any decoder failure is a bad picture
        raise PictureError("The picture could not be read") from error
    return picture.convert("RGBA")


def place(mesh, height_mm: float):
    """Scales to the height (metres in GLB), centres on x and z and stands it on y = 0."""
    import numpy as np

    low, high = mesh.bounds
    tall = float(high[1] - low[1])
    if tall <= 0:
        raise RuntimeError("The model came out flat")
    scale = height_mm / 1000.0 / tall
    move = np.eye(4)
    move[:3, :3] *= scale
    move[:3, 3] = -scale * np.array([(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2])
    mesh.apply_transform(move)
    return mesh


class Generator:
    def __init__(self, device: str = "cuda"):
        self.device = device
        self.lock = threading.Lock()
        self.load_lock = threading.Lock()
        self.cutout = None
        self.shapes: dict[str, object] = {}
        self.paints: dict[str, object] = {}
        self.load_seconds = 0.0

    def load(self, quality: str = DEFAULT_QUALITY):
        """Loads the models of one quality once; both qualities fit together on a 48 GB GPU."""
        with self.load_lock:
            if quality not in self.shapes:
                self._load(quality)

    def _load(self, quality: str):
        began = time.monotonic()
        from hy3dgen.rembg import BackgroundRemover
        from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline
        from hy3dgen.texgen import Hunyuan3DPaintPipeline

        preset = QUALITY[quality]
        if self.cutout is None:
            self.cutout = BackgroundRemover()
        shape = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(MODEL, subfolder=preset["shape"], use_safetensors=True, device=self.device)
        shape.enable_flashvdm(mc_algo="mc")
        self.paints[quality] = Hunyuan3DPaintPipeline.from_pretrained(MODEL, subfolder=preset["paint"])
        self.shapes[quality] = shape
        self.load_seconds += time.monotonic() - began

    def info(self) -> dict:
        return {"model": MODEL, "revision": CODE_REVISION, "loaded": DEFAULT_QUALITY in self.shapes, "qualities": sorted(self.shapes)}

    def generate(self, data: bytes, options: dict) -> tuple[bytes, dict]:
        """Returns the GLB bytes and timings. Raises PictureError for a bad picture."""
        import torch
        from hy3dgen.shapegen import DegenerateFaceRemover, FaceReducer, FloaterRemover

        settings = check_options(options)
        quality = settings["quality"]
        picture = open_picture(data)
        with self.lock, torch.inference_mode():
            self.load(quality)
            times = {}
            began = time.monotonic()
            # A picture with real transparency keeps it; otherwise the background is cut away.
            alpha = picture.getchannel("A")
            if alpha.getextrema()[0] == 255:
                picture = self.cutout(picture.convert("RGB"))
            times["cutoutSeconds"] = round(time.monotonic() - began, 2)
            began = time.monotonic()
            generator = torch.Generator(self.device).manual_seed(settings["seed"])
            mesh = self.shapes[quality](image=picture, num_inference_steps=settings["steps"], octree_resolution=settings["detail"],
                                        guidance_scale=5.0, generator=generator, mc_algo="mc")[0]
            times["shapeSeconds"] = round(time.monotonic() - began, 2)
            began = time.monotonic()
            mesh = FloaterRemover()(mesh)
            mesh = DegenerateFaceRemover()(mesh)
            mesh = FaceReducer()(mesh, max_facenum=settings["faces"])
            times["cleanSeconds"] = round(time.monotonic() - began, 2)
            began = time.monotonic()
            if settings["texture"]:
                mesh = self.paints[quality](mesh, image=picture)
            times["paintSeconds"] = round(time.monotonic() - began, 2)
            began = time.monotonic()
            mesh = place(mesh, settings["heightMm"])
            out = io.BytesIO()
            mesh.export(out, file_type="glb")
            times["exportSeconds"] = round(time.monotonic() - began, 2)
            torch.cuda.empty_cache()
        glb = out.getvalue()
        return glb, {**self.info(), **times, "quality": quality, "triangles": int(len(mesh.faces)), "bytes": len(glb),
                     "heightMm": settings["heightMm"], "detail": settings["detail"], "steps": settings["steps"]}
