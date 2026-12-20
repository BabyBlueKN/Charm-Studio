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
SHAPE = os.environ.get("CHARM_SHAPE_SUBFOLDER", "hunyuan3d-dit-v2-0-turbo")
PAINT = os.environ.get("CHARM_PAINT_SUBFOLDER", "hunyuan3d-paint-v2-0-turbo")
CODE_REVISION = os.environ.get("CHARM_HUNYUAN_REV", "f8db63096c8282cb27354314d896feba5ba6ff8a")

MAX_PICTURE_BYTES = 15_000_000
MAX_PICTURE_SIDE = 4096


class PictureError(ValueError):
    """The picture cannot be used; the message is safe to show."""


def check_options(options: dict) -> dict:
    """Bounded, typed options. Unknown keys are refused so a typo is not silently ignored."""
    allowed = {"heightMm", "texture", "seed", "faces", "detail"}
    unknown = set(options) - allowed
    if unknown:
        raise PictureError("Unknown option: " + ", ".join(sorted(unknown)))
    height = float(options.get("heightMm", 60))
    if not 5 <= height <= 500:
        raise PictureError("heightMm must be 5 to 500")
    faces = int(options.get("faces", 60000))
    if not 5000 <= faces <= 300000:
        raise PictureError("faces must be 5000 to 300000")
    detail = int(options.get("detail", 256))
    if detail not in (128, 192, 256, 320, 384):
        raise PictureError("detail must be 128, 192, 256, 320 or 384")
    seed = int(options.get("seed", 1234))
    if not 0 <= seed < 2**31:
        raise PictureError("seed must be 0 to 2^31")
    return {"heightMm": height, "texture": bool(options.get("texture", True)), "seed": seed, "faces": faces, "detail": detail}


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
        self.shape = None
        self.paint = None
        self.cutout = None
        self.load_seconds = 0.0

    def load(self):
        with self.load_lock:
            if self.shape is None:
                self._load()

    def _load(self):
        began = time.monotonic()
        from hy3dgen.rembg import BackgroundRemover
        from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline
        from hy3dgen.texgen import Hunyuan3DPaintPipeline

        self.cutout = BackgroundRemover()
        self.shape = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(MODEL, subfolder=SHAPE, use_safetensors=True, device=self.device)
        self.shape.enable_flashvdm(mc_algo="mc")
        self.paint = Hunyuan3DPaintPipeline.from_pretrained(MODEL, subfolder=PAINT)
        self.load_seconds = time.monotonic() - began

    def info(self) -> dict:
        return {"model": f"{MODEL}/{SHAPE}+{PAINT}", "revision": CODE_REVISION, "loaded": self.shape is not None}

    def generate(self, data: bytes, options: dict) -> tuple[bytes, dict]:
        """Returns the GLB bytes and timings. Raises PictureError for a bad picture."""
        import torch
        from hy3dgen.shapegen import DegenerateFaceRemover, FaceReducer, FloaterRemover

        settings = check_options(options)
        picture = open_picture(data)
        with self.lock, torch.inference_mode():
            self.load()
            times = {}
            began = time.monotonic()
            # A picture with real transparency keeps it; otherwise the background is cut away.
            alpha = picture.getchannel("A")
            if alpha.getextrema()[0] == 255:
                picture = self.cutout(picture.convert("RGB"))
            times["cutoutSeconds"] = round(time.monotonic() - began, 2)
            began = time.monotonic()
            generator = torch.Generator(self.device).manual_seed(settings["seed"])
            mesh = self.shape(image=picture, num_inference_steps=5, octree_resolution=settings["detail"],
                              guidance_scale=5.0, generator=generator, mc_algo="mc")[0]
            times["shapeSeconds"] = round(time.monotonic() - began, 2)
            began = time.monotonic()
            mesh = FloaterRemover()(mesh)
            mesh = DegenerateFaceRemover()(mesh)
            mesh = FaceReducer()(mesh, max_facenum=settings["faces"])
            if settings["texture"]:
                mesh = self.paint(mesh, image=picture)
            times["paintSeconds"] = round(time.monotonic() - began, 2)
            mesh = place(mesh, settings["heightMm"])
            out = io.BytesIO()
            mesh.export(out, file_type="glb")
            torch.cuda.empty_cache()
        glb = out.getvalue()
        return glb, {**self.info(), **times, "triangles": int(len(mesh.faces)), "bytes": len(glb), "heightMm": settings["heightMm"]}
