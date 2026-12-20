# Picture to 3D model on RunPod

Owner request, 2026-12-20: a photo or picture becomes a 3D model that opens in the 3D Editor, with the GPU work on RunPod. The owner reaches RunPod only through the RunPod MCP tools (OAuth sign-in, no API key) and uses AI only through MCP.

Status: the comparison and choice below are research. The worker, gateway and client are in the repo with tests that run without a GPU. The owner approved the test run on 2026-12-20, but RunPod refused to create the Pod because the account balance is USD 0 (prepaid). **No GPU run has happened yet**: install, quality, time and cost per model are unmeasured until the account has credit.

## Models compared

Checked 2026-12-20 against each project's licence file, model card or README. VRAM and times are what the projects publish, not our measurements.

| Model | Licence: code and weights | Personal / commercial | Region limits | Colours | VRAM (published) | Time per model (published) | Install on a stock PyTorch image |
|---|---|---|---|---|---|---|---|
| **Hunyuan3D-2 (2.0)**, Tencent | Tencent Hunyuan 3D 2.0 Community Licence | Yes and yes, up to 1 million monthly users of the licensee's products | **Not licensed in the EU, UK or South Korea.** Use, and use of the output, only outside them | Texture (UV map) from its own paint model | 6 GB shape, 16 GB shape and texture | Turbo shape a few seconds; texture tens of seconds | Pip packages plus two small CUDA extensions of its own |
| Hunyuan3D-2.1, Tencent | Tencent Hunyuan 3D 2.1 Community Licence, same terms | Same | Same, and the model card blocks EU downloads | PBR texture | 10 GB shape, 21 GB texture, 29 GB both | Slower than 2.0 turbo | Heavier: pinned old libraries, Blender `bpy`, Real-ESRGAN, CuPy |
| TRELLIS.2, Microsoft | MIT | Yes and yes for the model; **nvdiffrast is NVIDIA's non-commercial licence**; DINOv3 is Meta's DINOv3 licence and is gated | None in the licence | PBR texture | Not published; 4 B parameters, about 24 GB in practice | Seconds on an H100 at the lowest detail | Several CUDA extensions; the DINOv3 download needs a Hugging Face account and token |
| TRELLIS (1), Microsoft | MIT | Yes and yes for the model; nvdiffrast and the Gaussian rasteriser are non-commercial | None in the licence | Texture baked from Gaussians | About 16 GB | About a minute | Many CUDA extensions (spconv, kaolin, nvdiffrast, two rasterisers) |
| Stable Fast 3D / SPAR3D, Stability AI | Stability AI Community Licence | Yes; commercial free below USD 1 million yearly revenue | None | Texture | 6 GB / 10.5 GB | About a second | Simple, but gated downloads (account and contact details) |

Sources: [Hunyuan3D-2 licence](https://github.com/Tencent-Hunyuan/Hunyuan3D-2/blob/main/LICENSE) and [README](https://github.com/Tencent-Hunyuan/Hunyuan3D-2), [Hunyuan3D-2.1 model card](https://huggingface.co/tencent/Hunyuan3D-2.1), [TRELLIS.2 model card](https://huggingface.co/microsoft/TRELLIS.2-4B), [Stable Fast 3D](https://huggingface.co/stabilityai/stable-fast-3d), [SPAR3D](https://huggingface.co/stabilityai/stable-point-aware-3d).

## Choice: Hunyuan3D-2, turbo shape and turbo paint

- **Coloured and printable.** It makes a closed shape first and paints it from the picture; the 3D Editor reads GLB textures (CX-38), so the colours come in.
- **Licence fits the owner:** personal and commercial use, the outputs belong to the user ("Tencent claims no rights in Outputs"), no non-commercial parts in its own pipeline (it has its own rasteriser, not nvdiffrast). The limit is the territory: it is not licensed in the EU, the UK or South Korea, so the GPU is placed in a US data centre and the owner must not use it from those regions.
- **Fits a 24 GB GPU**, the cheapest class RunPod has in stock (RTX 4090, L4).
- **Installs on RunPod's stock PyTorch image** with no image build: we have no Docker on this computer, and RunPod builds images only from a connected GitHub account.
- No account, token or gated download is needed for the weights (TRELLIS.2 needs a Hugging Face token for DINOv3).

Next upgrade to try: TRELLIS.2 when its quality is needed and the owner accepts the non-commercial nvdiffrast part, or Hunyuan3D-2.1 when PBR materials matter. Both change only `pipeline.py` and `install.sh`.

## Why a Pod with its own gateway, not a Serverless queue endpoint

The brief preferred a queue endpoint with no minimum workers. That route needs something to carry the bytes: a picture of 100 kB is about 135 000 characters of base64, and a coloured model is several megabytes. The RunPod MCP tools put every request and job result into Claude's context and cap their output (one read of the template catalogue stopped at 18 entries), so they can start and stop GPUs but cannot carry pictures or models. Calling the queue endpoint's HTTPS API directly needs a RunPod API key, which the owner does not have and does not want.

A Pod has an HTTPS proxy (`https://<pod id>-8000.proxy.runpod.net`) that needs no RunPod key. Our gateway (`workers/image-to-3d/server.py`) runs there and accepts requests only with a token made for that one Pod (`node tools/image-to-3d.mjs token`), which Claude passes in the Pod's environment when it creates the Pod. That token is not a RunPod key, cannot spend money and dies with the Pod.

The flow:

1. Claude creates the Pod with the RunPod MCP `create-pod` tool: the stock image `runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04`, a US data centre, port `8000/http`, the token and the commit to run in its environment. Its start command fetches `workers/image-to-3d/start.sh` from this repository at that commit; the first start installs and downloads into `/workspace`.
2. `node tools/image-to-3d.mjs connect <pod id> <token>`, then `node tools/image-to-3d.mjs make <picture> <model.glb> --height 60`: the picture goes to the Pod, the GLB comes back, in metres, Y up, standing on the ground, as tall as asked.
3. The model opens in the 3D Editor with Open (the Splitter's "Open a 3D model" too). The charm_studio MCP tools have no "open a file" tool, and adding one would give the MCP adapter file access it is built without, so this stays the owner's click.
4. Claude deletes the Pod with `delete-pod`. If that is forgotten, the gateway removes its own Pod after 20 minutes with no request (`CHARM_IDLE_MINUTES`; it uses `runpodctl` inside the Pod), and the Pod is created with `stopAt` two hours ahead as a last stop that does not depend on our code (a stopped Pod bills only its disk, cents a day, until it is deleted).

`workers/image-to-3d/handler.py` and the `Dockerfile` are the same pipeline as a Serverless queue worker, for when Charm Studio has the hosted proxy of [09-RUNPOD](../ai-sticker-production/09-RUNPOD.md) or a key of its own. The app itself does not call any of this yet: an in-app button would need either a RunPod key in the app or the hosted proxy, and the owner wants neither now. Left out on purpose.

## Privacy and safety

- Pictures and models stay in the gateway's memory only, are never logged, and are dropped once the model is downloaded or after 30 minutes. The token is compared in constant time; every route needs it.
- Pictures are bounded (15 MB, 4096 px, PNG/JPEG/WebP); options are bounded and unknown options refused.
- Secure Cloud GPUs only, in a US data centre (licence territory, and the owner's pictures do not go to community hosts).
- The worker code fetches Hunyuan3D-2 from Tencent's GitHub at a pinned commit and the weights from Tencent's Hugging Face page; nothing third-party is run from an unknown image.

## Cost

Prices from the RunPod catalogue read of 2026-12-20 (`list-gpu-types`): RTX 4090, 24 GB, Secure Cloud **USD 0.89 per hour** (Community 0.34, Serverless 1.34), in stock HIGH in US-IL-1. The Pod bills from creation to deletion; there is no charge while it does not exist.

| | Estimate (not measured) |
|---|---|
| First start on a new Pod: install and about 15 GB of weights | about 15 minutes, USD 0.22 |
| Each picture after that | about 1 minute, USD 0.015 |
| Disk while the Pod exists (30 GB container, 50 GB /workspace) | under USD 0.01 per hour |
| Idle | nothing once deleted; at most 20 minutes (USD 0.30) if Claude forgets |

The first start repeats on every new Pod. If the owner uses it often, a 40 GB network volume in the same data centre keeps the install and weights (about USD 2.80 a month at USD 0.07 per GB) and later starts take about two minutes.

Measured results go in `docs/changes/2026-12-20-claude-image-to-3d-55845c.md` once the first run has happened.
