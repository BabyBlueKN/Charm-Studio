"""RunPod Serverless (queue) worker for the same pipeline: the route for when Charm Studio has a
hosted proxy or a RunPod key of its own (docs/ai-sticker-production/09-RUNPOD.md).

Input, as `input` of POST /run (gpuRemote.ts runPod sends this shape):
    {"workload": "image-to-3d", "task": "image-to-3d", "idempotencyKey": "<uuid>",
     "payload": {"version": 1, "image": "<base64 PNG/JPEG/WebP>", "options": {"heightMm": 60}}}
Output:
    {"model", "revision", "glb": "<base64>", "triangles", "bytes", timings...}
or {"refused": true, "error": "..."} for a picture that cannot be used.

The GLB comes back inside the job output, so keep it within the platform's output limit: the
default 60 000 faces and a 1024 px texture stay near 3 MB, 4 MB as base64.
"""
import base64
import binascii

import runpod

from pipeline import Generator, PictureError

MAX_GLB_BYTES = 7_000_000
generator = Generator()


def handler(event):
    request = event.get("input") or {}
    if request.get("task") != "image-to-3d":
        return {"refused": True, "error": "This worker only makes 3D models from pictures"}
    payload = request.get("payload") or {}
    if payload.get("version") != 1 or not isinstance(payload.get("image"), str):
        return {"refused": True, "error": "Send payload version 1 with image as base64"}
    try:
        picture = base64.b64decode(payload["image"], validate=True)
        glb, info = generator.generate(picture, payload.get("options") or {})
    except (PictureError, binascii.Error) as error:
        return {"refused": True, "error": str(error)}
    if len(glb) > MAX_GLB_BYTES:
        return {"refused": True, "error": "The model is too large to send back; ask for fewer faces"}
    return {**info, "glb": base64.b64encode(glb).decode()}


if __name__ == "__main__":
    generator.load()
    runpod.serverless.start({"handler": handler})
