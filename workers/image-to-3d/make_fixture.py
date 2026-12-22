"""Writes tools/fixtures/image-to-3d-box.glb: a box we made, painted with a two-colour picture,
exported the way pipeline.py exports a model (trimesh GLB after place()). The client test opens
it with Charm Studio's own reader, so a change in the worker's output format shows up in CI
without a GPU. Run: python -I workers/image-to-3d/make_fixture.py (needs trimesh, numpy, pillow).
"""
import io
import os
import sys

import numpy as np
import trimesh
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pipeline import place  # noqa: E402

box = trimesh.creation.box(extents=(1.0, 2.0, 0.5))  # model units, as Hunyuan3D-2 gives them
box.apply_translation((0.3, -0.4, 0.1))
picture = Image.new("RGB", (8, 8), (40, 160, 70))  # green, with a red top half
picture.paste((200, 40, 40), (0, 0, 8, 4))
v = box.vertices
uv = np.stack([(v[:, 0] - v[:, 0].min()) / np.ptp(v[:, 0]), (v[:, 1] - v[:, 1].min()) / np.ptp(v[:, 1])], axis=1)
box.visual = trimesh.visual.TextureVisuals(uv=uv, image=picture)
place(box, 60)
out = io.BytesIO()
box.export(out, file_type="glb")
target = os.path.join(os.path.dirname(__file__), "..", "..", "tools", "fixtures", "image-to-3d-box.glb")
with open(target, "wb") as f:
    f.write(out.getvalue())
print(len(out.getvalue()), "bytes", box.bounds.tolist())
