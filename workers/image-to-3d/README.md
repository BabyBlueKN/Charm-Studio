# Image to 3D worker

A picture becomes a coloured GLB (metres, Y up, standing on the ground, as tall as asked) with Hunyuan3D-2 on a RunPod GPU. Why this model and this route, licence limits and cost: [docs/research/IMAGE_TO_3D.md](../../docs/research/IMAGE_TO_3D.md).

| File | What it is |
|---|---|
| `pipeline.py` | Loads Hunyuan3D-2 turbo shape and paint once; picture to GLB |
| `server.py` | Private gateway for a Pod: bearer token, one job at a time, nothing kept or logged, removes its Pod when idle |
| `handler.py` | The same pipeline as a RunPod Serverless queue worker (for a hosted proxy later) |
| `install.sh` | Installs Hunyuan3D-2 at a pinned commit and builds its two CUDA parts |
| `start.sh` | Pod start command on the stock `runpod/pytorch` image: fetches this folder at one commit, installs once into `/workspace`, runs the gateway |
| `Dockerfile` | Image for Serverless or a Pod, when an image can be built |
| `requirements.txt`, `requirements.lock` | Pinned main libraries; the full list measured on the test Pod |
| `make_fixture.py` | Writes `tools/fixtures/image-to-3d-box.glb`, a box we made, exported like a real model, for the client test |
| `test_server.py` | Gateway contract with a stand-in generator: `python -I -m unittest discover -s workers/image-to-3d -p "test_*.py"` |

The client is `tools/image-to-3d.mjs` (`token`, `connect`, `make`). Never put the owner's pictures or models in this folder, its tests or the repository.

Licence: Hunyuan3D-2 is not part of Charm Studio and is not copied here; it is fetched on the GPU machine under the Tencent Hunyuan 3D 2.0 Community Licence, which does not apply in the European Union, the United Kingdom or South Korea.
