# Image to 3D worker

A picture becomes a coloured GLB (metres, Y up, standing on the ground, as tall as asked) on a RunPod GPU: TripoSG makes the shape (`best`, the default) or Hunyuan3D-2 does (`full`, `fast`), and Hunyuan3D-2's turbo paint model colours it. Why this model and this route, licence limits and cost: [docs/research/IMAGE_TO_3D.md](../../docs/research/IMAGE_TO_3D.md).

| File | What it is |
|---|---|
| `pipeline.py` | Loads the shape and paint models once per quality; picture to GLB |
| `server.py` | Private gateway for a Pod: bearer key of which it knows only the fingerprint, one job at a time, nothing kept or logged, removes its Pod after a while without work (counted from when the models are loaded), when they do not load in time (`CHARM_READY_BY`), when it is asked to (`POST /remove`) and when the money is used up (`POST /until`). When RunPod refuses the removal it tries a limited number of times and then exits |
| `project.py` | Lays the owner's own picture (and optional back, left and right pictures) onto the painted model's colours; CPU only, about 20 to 50 s. Also a command: `python project.py model.glb front.png out.glb [--back b.png] [--left l.png] [--right r.png]` |
| `handler.py` | The same pipeline as a RunPod Serverless queue worker (for a hosted proxy later) |
| `install.sh` | Installs Hunyuan3D-2 and TripoSG at pinned commits and builds their CUDA parts |
| `start.sh` | Pod start command on the stock `runpod/pytorch` image: fetches this folder at one commit, installs into `/workspace`, runs the gateway |
| `Dockerfile` | Image for Serverless or a Pod, when an image can be built |
| `requirements.txt`, `requirements.lock` | Pinned main libraries; the full list measured on the test Pod |
| `make_fixture.py` | Writes `tools/fixtures/image-to-3d-box.glb`, a box we made, exported like a real model, for the client test |
| `test_server.py` | Gateway contract with a stand-in generator: `python -I -m unittest discover -s workers/image-to-3d -p "test_*.py"` |

The client is `tools/image-to-3d.mjs` (`ask`, `rent`, `connect`, `rentals`, `forget`, `make`, `fetch`). Never put the owner's pictures or models in this folder, its tests or the repository.

Licence: Hunyuan3D-2 and TripoSG are not part of Charm Studio and are not copied here; they are fetched on the GPU machine. Hunyuan3D-2 is under the Tencent Hunyuan 3D 2.0 Community Licence, which does not apply in the European Union, the United Kingdom or South Korea; TripoSG is MIT. TripoSG's own background remover (BRIA RMBG-1.4, non-commercial) is not used.
