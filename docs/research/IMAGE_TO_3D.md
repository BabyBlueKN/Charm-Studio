# Picture to 3D model on RunPod

Owner request, 2026-12-20: a photo or picture becomes a 3D model that opens in the 3D Editor, with the GPU work on RunPod. The owner reaches RunPod only through the RunPod MCP tools (OAuth sign-in, no API key) and uses AI only through MCP.

Status: TripoSG shape + Hunyuan3D-2 turbo paint is the worker's `best` quality since 2026-12-20, measured on the owner's picture (see "TripoSG in the worker"); model comparison on the owner's test picture done on 2026-12-20 (see "Comparison on the owner's picture"); first measured end to end on 2026-12-20 with the owner's test picture (a character render, kept out of the repo): picture to GLB on a RunPod A40 in 114 s, opened in the 3D Editor in 4 s at 44.02 × 62.4 × 60 mm with its colours, saved as a Bambu 3MF. Whole test, including the install and two fixes, cost USD 0.21. See "Measured" below. One picture is not a quality study; printing the result is untested.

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

## Choice: TripoSG shape, Hunyuan3D-2 paint (three quality settings)

- **Coloured and printable.** It makes a closed shape first and paints it from the picture; the 3D Editor reads GLB textures (CX-38), so the colours come in.
- **Licence fits the owner:** personal and commercial use, the outputs belong to the user ("Tencent claims no rights in Outputs"), no non-commercial parts in its own pipeline (it has its own rasteriser, not nvdiffrast). The limit is the territory: it is not licensed in the EU, the UK or South Korea, so the GPU is placed outside them (the test ran in Canada, CA-MTL-1) and the owner must not use it from those regions.
- **Fits a 24 GB GPU** (16 GB published). The owner chose 48 GB for headroom (2026-12-20): an A40 at USD 0.59/h is also cheaper than a 24 GB RTX 4090 at USD 0.89/h on Secure Cloud.
- **Installs on RunPod's stock PyTorch image** with no image build: we have no Docker on this computer, and RunPod builds images only from a connected GitHub account.
- No account, token or gated download is needed for the weights (TRELLIS.2 needs a Hugging Face token for DINOv3).

- **Settings in the worker** (`--quality`, `--tries`), all painted by Hunyuan3D-2's turbo paint model: `best` (default) = TripoSG shape (VAST, MIT; 50 steps, 150k faces). `full` = Hunyuan3D-2 full shape model (50 steps, detail 384, 150k faces). `fast` = Hunyuan3D-2 turbo shape (5 steps, detail 256, 60k faces), about 2 minutes. The full paint model is not used: it left grey specks over the whole model in the 3D Editor at both 60k and 150k faces, and the turbo paint did not. `--tries N` makes N models with seeds seed, seed+1, … and keeps the one whose front view (rendered from the painted model) best matches the picture's outline and colours.
- **Why TripoSG for the shape:** it was the only open model whose head, open mouth and toes came near the Meshy reference (comparison below), and its code and weights are MIT. Its own background remover, BRIA RMBG-1.4, is non-commercial, so the worker does not load it: the picture is cut out with rembg (u2net, as for Hunyuan3D-2) and prepared as TripoSG does (on white, cropped, padded square by 10 %). TripoSG and Hunyuan3D-2 use the same axes, so the paint and the front-view check need no turn.
- **TRELLIS.2 run, not chosen:** measured on the owner's picture (below), it is as close to Meshy as TripoSG in shape, with smoother colour areas but greener, more saturated colours than the picture. It stays a comparison model: nvdiffrast inside it is NVIDIA's non-commercial licence, its BRIA RMBG-2.0 remover is non-commercial (stubbed in our script), and its DINOv3 encoder is gated. The owner's Meta approval came by e-mail (Meta's own download links), while the Hugging Face repo still answered 403 for the owner's token; Meta's ViT-L/16 LVD-1689M checkpoint was therefore downloaded on the Pod and converted with transformers' own converter (`compare/convert_dinov3.py`), whose check matched Meta's published output to 3 decimals. TRELLIS.2 at its pinned commit uses transformers 4 names; transformers 5.27.1 renamed them, so `run_trellis2.py` patches its feature extraction.
- **The picture's own colours on the model (2026-12-21, `workers/image-to-3d/project.py`):** every shape model paints colours it invents. On cartoon pictures they came out too dark and brown (TRELLIS.2 on Snow White) or with a speckled, broken face (TripoSG + Hunyuan turbo paint), while the owner's Meshy model looks like the picture itself. The worker now lays the picture onto the painted model: the model's outline is fitted to the picture's (orthographic, IoU 0.89 to 0.93 on the test pictures; below 0.6 the picture is not used), every texel that the front camera sees squarely takes the picture's colour, and surfaces no picture shows keep the paint, recoloured by a palette learnt where both are seen (each paint colour moves to the picture colour it stood for). Optional back, left and right pictures of the same character are laid on the same way; the front picture wins wherever it sees the surface well. Thin dark drawn lines are taken out first and the texture gets a 5-texel median, because the 3D Editor and a multi-colour printer give each triangle the colour at its centre, so a drawn outline became a row of black triangles. Spreading colours by place (nearest seen surface) was tried and dropped: it left skin and hair wedges on the back. Extra views can be drawn from the front picture by the image model (ChatGPT's, through Codex, as for photo redraws): on the Belle benchmark they gave a matching back of the hair and dress; the side drawings needed their left and right swapped (the model drew "left" as the right side). Results and times below.
- **Meshy comparison and print cleanup (2026-12-21):** against the owner's Meshy Belle (732k faces, clean colours, but it re-posed the rose and added a hair band), ours keeps the picture's pose and face and has a closer back, but in the 3D Editor's one colour per triangle Meshy is clearly cleaner. Changes: line removal now also takes lines that are darker than their surroundings (brown strands on brown hair, fold lines), triangles are split where colours meet (up to 3 rounds, at most 1.2M; Belle went from 298k to about 360k, only on colour edges), and drawn extra views must fit the shape at 0.85 or are left out (Belle's drawn sides fitted 0.79 and 0.81 and painted a second rose and a smeared face on the side). A stricter slant limit for the front picture paled the curved face and rose and was dropped. What remains is the shape's: TRELLIS.2 put Belle's rose out to the side on a long stem, so the side cannot look like Meshy's whatever the paint.
- **Direct3D-V3 1.1 and VecShape (DreamTech, MIT; tried 2026-12-21):** VecShape makes a rough shape from the picture and Direct3D-V3 rebuilds it in detail (shape only; its colour model is not released). It installs in about 5 minutes on top of the restored TRELLIS.2 environment (same PyTorch 2.6 and FlashAttention; one line patched for transformers 5's DINOv3), so no second archive is kept. On an A40: VecShape 71 s, Direct3D-V3 at 1024 124 to 148 s, 13.8 GB peak. Its shapes beat TRELLIS.2's from the side: Belle holds the rose at her chest as in Meshy's model, and Belle's drawn side views now fit (0.87, against 0.79 to 0.81 on TRELLIS.2), so all four pictures are used. Colours come from `paint_from` (TRELLIS.2's paint, nearest surface, as a start) then the pictures. Open: speckles remain on the face and shell in the 3D Editor; 400k triangles make a 50 MB file; ChatGPT refused the recommended clay pictures of both characters, so the colour picture was used. The default normal-map helper (Qwen-Image) is research-only and was not used.
- **TRELLIS.2 kept for comparisons without reinstalling:** the finished install (venv, code, TRELLIS.2-4B and DINOv3 weights, u2net) is one 18.5 GB archive on the owner's RunPod global volume `charm-trellis2` (first 100 GB free, plus small per-request charges; private to the account). A new A40 Pod copies and unpacks it in about 5 minutes and has a model 11.5 minutes after the create (about USD 0.12), against 45 minutes with an install. A network volume (USD 0.07 to 0.09 per GB per month, one data center) or a stopped Pod (USD 0.20 per GB per month) would cost more; a public container image cannot hold DINOv3 or nvdiffrast. Scripts: `compare/trellis2-pack.sh`, `trellis2-restore.sh`, `trellis2-run.sh`.

## Why a Pod with its own gateway, not a Serverless queue endpoint

The brief preferred a queue endpoint with no minimum workers. That route needs something to carry the bytes: a picture of 100 kB is about 135 000 characters of base64, and a coloured model is several megabytes. The RunPod MCP tools put every request and job result into Claude's context and cap their output (one read of the template catalogue stopped at 18 entries), so they can start and stop GPUs but cannot carry pictures or models. Calling the queue endpoint's HTTPS API directly needs a RunPod API key, which the owner does not have and does not want.

A Pod has an HTTPS proxy (`https://<pod id>-8000.proxy.runpod.net`) that needs no RunPod key. Our gateway (`workers/image-to-3d/server.py`) runs there and accepts requests only with a token made for that one Pod (`node tools/image-to-3d.mjs token`), which Claude passes in the Pod's environment when it creates the Pod. That token is not a RunPod key, cannot spend money and dies with the Pod.

The flow:

1. Before any Pod is created, Claude reads the live price and stock (`list-gpu-types`, `list-data-centers` with GPU availability) and tells the owner the GPU, its price per hour, the data centre and the expected total for the run (with disk), and creates nothing until the owner says yes in the conversation. A new price, GPU or data centre needs a new yes.
2. Claude creates the Pod with the RunPod MCP `create-pod` tool: the stock image `runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04`, an A40 (48 GB) on Secure Cloud, a 30 GB container disk and 50 GB at `/workspace`, port `8000/http`, the token and the commit to run in its environment, and always an explicit `dataCenterIds` list so RunPod cannot place it in the EU, UK or South Korea (Tencent's licence territory; EU-SE-1 showed A40 stock on 2026-12-21, so leaving the list out is not safe). The allowed list, from `list-data-centers` on 2026-12-21 (every NORTH_AMERICA data centre plus AP-JP-1, AP-IN-1, AP-IN-2 and OC-AU-1; none in EUROPE, which includes EUR-IS and EUR-NO, and none in Korea):
   `["CA-MTL-1","CA-MTL-3","CA-MTL-4","CA-WPG-1","US-CA-2","US-CO-1","US-GA-2","US-IL-1","US-KS-2","US-MD-1","US-MO-1","US-MO-2","US-NC-1","US-NC-2","US-NC-3","US-NE-1","US-PA-1","US-TX-3","US-TX-4","US-WA-1","US-WA-2","AP-JP-1","AP-IN-1","AP-IN-2","OC-AU-1"]`. A data centre RunPod adds later is used only after it is checked and added here. Its start command fetches `workers/image-to-3d/start.sh` from this repository at that commit; the first start installs and downloads into `/workspace`. If the fetch, install or start fails, `start.sh` removes the Pod instead of letting RunPod restart it in a loop.
3. `CHARM_I23D_TOKEN=<token> node tools/image-to-3d.mjs connect <pod id>` (or the token on standard input; never as an argument), then `node tools/image-to-3d.mjs make <picture> <model.glb> --height 60`: the picture goes to the Pod, the GLB comes back, in metres, Y up, standing on the ground, as tall as asked. The Pod keeps the model until the client has saved it, so after a timeout or a broken download `node tools/image-to-3d.mjs fetch <job id> <model.glb>` gets it without paying for it again.
4. The model opens in the 3D Editor with Open (the Splitter's "Open a 3D model" too). The charm_studio MCP tools have no "open a file" tool, and adding one would give the MCP adapter file access it is built without, so this stays the owner's click.
5. Claude deletes the Pod with `delete-pod` and reads `list-pods` to confirm it is gone. If that is forgotten, the gateway removes its own Pod after 20 minutes with no real request (`CHARM_IDLE_MINUTES`; polls of unknown jobs do not count). It uses `runpodctl` inside the Pod, retries every 30 seconds for 5 minutes, and exits only if that fails. A job that runs past `CHARM_JOB_MINUTES` (30) is marked failed and the Pod is removed the same way, since a hung model would otherwise keep it busy for ever. Exiting is not a sure stop: RunPod can restart a container whose main process ended, and the Pod then bills on until the idle limit removes it or `stopAt` comes. So the Pod is always created with `stopAt` two hours ahead, the last stop, which does not depend on our code. `stopAt` only stops the Pod and does not delete it: a stopped Pod still bills its 50 GB volume at USD 0.20 per GB per month (about USD 0.33 a day) until it is deleted, so a stopped Pod must still be deleted.

`workers/image-to-3d/handler.py` and the `Dockerfile` are the same pipeline as a Serverless queue worker, for when Charm Studio has the hosted proxy of [09-RUNPOD](../ai-sticker-production/09-RUNPOD.md) or a key of its own. The app itself does not call any of this yet: an in-app button would need either a RunPod key in the app or the hosted proxy, and the owner wants neither now. Left out on purpose.

## Privacy and safety

- Pictures and models stay in the gateway's memory only, are never logged, and are dropped once the model is downloaded or after 30 minutes. The token is compared in constant time; every route needs it.
- Pictures are bounded (15 MB, 4096 px, PNG/JPEG/WebP); options are bounded and unknown options refused.
- Secure Cloud GPUs only, in a data centre outside the EU, UK and South Korea (licence territory), so the owner's pictures do not go to community hosts.
- The worker code fetches Hunyuan3D-2 from Tencent's GitHub at a pinned commit and the weights from Tencent's Hugging Face page; nothing third-party is run from an unknown image.

## Cost

Prices from the RunPod catalogue read of 2026-12-20 (`list-gpu-types`, Secure Cloud): A40 48 GB **USD 0.59 per hour** (in stock LOW in CA-MTL-1 and EU-SE-1); RTX 4090 24 GB USD 0.89; L40S 48 GB USD 1.09. The Pod bills from creation to deletion; nothing bills when it does not exist.

| | Measured 2026-12-20 on an A40 |
|---|---|
| First start on a new Pod: pip install, two CUDA builds, 28 GB of weights, models on the GPU | about 13 minutes including one restart for a bug in the install check (fixed); about 8 minutes without it |
| One picture, models loaded | 114 s on the Pod (background cut 2 s, shape 7 s, painting 69 s, the rest export), 117 s from this computer; about USD 0.02 |
| Opening in the 3D Editor | 4.0 s (Chrome, this computer) |
| The whole test: a 4090 Pod for 40 s, then the A40 Pod for 22 minutes | **USD 0.21** (balance 20.00 to 19.79) |
| Idle | nothing after deletion; the Pod removes itself after 20 idle minutes and stops at a fixed time |

The first start repeats on every new Pod (USD 0.08 to 0.13 of A40 time). If the owner uses it often, a 40 GB network volume in the same data centre keeps the install and weights (about USD 2.80 a month at USD 0.07 per GB) and later starts take about two minutes.

## Measured

Owner's test picture (1212 × 1212 JPEG, character render on a plain background), defaults (`--height 60`, 60 000 faces, detail 256, seed 1234):

- GLB 3.95 MB: 60 000 triangles, one 2.5 MB PNG texture with UVs, 44.02 × 60 × 62.40 mm, standing on y = 0.
- The 3D Editor opened it as one imported mesh in 4.0 s, showed "Colours in this file" with 10 filament matches (greens, red, grey, black, pink), and saved a Bambu 3MF (0.99 MB).
- Limits seen: the Editor shows Volume "—", so the mesh is probably not closed everywhere; the face and eyes are painted with patches where the picture's flat colours meet; nothing was sliced or printed.

Problems found and fixed on the Pod: the install check imported a CUDA part before PyTorch (container restart loop); pymeshlab 2025.7 cannot read PLY, which Hunyuan3D-2 uses to reduce faces, so it is pinned to 2023.12.post3. `requirements.lock` is the full package list measured on the Pod.

## TripoSG in the worker (2026-12-20)

Measured on the owner's picture, third A40 Pod (CA-MTL-1, USD 0.59/h), commit 16a0f3f, `--quality best --tries 3`:

- Install of the worker with TripoSG on the stock image: 9.5 minutes from Pod start to the gateway (on the Pod's network volume); first model load 2.5 minutes (downloads included).
- Per try: TripoSG shape 25 s (1.9M faces), clean-up and face reduction to 150k about 2.5 minutes (pymeshlab on the CPU), turbo paint about 55 s. Three tries 11.5 minutes; job 12.5 minutes. Chosen try: outline overlap 0.83, colour error 0.18 (the old `best` with the full paint: 0.83 and 0.20).
- 3D Editor (Chrome): opened in 3.5 s, 6.2 MB GLB. **No grey specks**; head, open mouth, eyes, toes and bulb close to the Meshy reference. The face's colour areas have rougher edges than Meshy's, and the bulb shows dark green bands where the Editor's colour match splits two greens.
- Faster next step, not done: reduce TripoSG's 1.9M faces on the GPU or with TripoSG's own quadric simplify before the clean-up, which takes most of each try.

## Comparison on the owner's picture (2026-12-20)

Same picture (character render, kept out of the repo), each model's own defaults or best settings, one A40 48 GB Pod (USD 0.59/h), every result opened in the 3D Editor and photographed from the front and side. The owner's Meshy result (a commercial service) is the reference. Scripts: `workers/image-to-3d/compare/`.

| Run | Time on the A40 (models loaded) | Faces | In the 3D Editor |
|---|---|---|---|
| Meshy (reference, not ours) | — | 330k | Clean shape and colours; open mouth, teeth, toes |
| Hunyuan3D-2 fast (turbo shape + turbo paint) | 114 s | 60k | Right overall shape; face colours in patches; small grey dots |
| Hunyuan3D-2 full shape + full paint, best of 3 tries | 629 s for 3 | 150k | Better eyes, nose holes and toes; grey specks all over |
| Hunyuan3D-2.1 (shape + PBR paint) | 68 s shape + 159 s paint (+168 s load) | 40k | Smooth clean shape, but a flat ground plate came out under it; flat colours, rough eyes |
| TRELLIS (v1, image-large) | 15 s + 94 s bake | 32k | Worst: bulb too big and lumpy, blotchy colours, model faces backwards |
| **TripoSG shape + Hunyuan3D-2 full paint** | 27 s shape (1.9M faces) + 122 s paint at 150k | 150k | **Closest to Meshy**: head, mouth, face and toes; grey specks from the full paint (also at 60k: 49 s paint) |
| TRELLIS.2-4B (Meta's DINOv3 converted, picture cut out with rembg) | 206 s generate + 51 s bake (+130 s load) | 294k | **As close as TripoSG**: head, open mouth, teeth, toes; smooth colour areas, but brighter, more saturated greens than the picture; 21 MB GLB, opened in 13 s |
| TripoSG shape + Hunyuan3D-2 turbo paint (the worker's `best`, below) | 25 s + about 2.5 min clean-up + 55 s paint per try | 150k | Closest with TRELLIS.2; no specks; colours nearer the picture's teal; rougher colour edges |

TripoSG shape + turbo paint was not finished on that Pod (its 75 GB volume filled up); it is measured above as the worker's `best`. All our models were closed (trimesh: watertight, no open edges), so the Editor's Volume "—" is not caused by holes.

Cost of the comparison: USD 1.32 (balance 19.79 to 18.47), one A40 Pod for about 2 h 15 min including all installs. Install problems found and fixed in the scripts: Hunyuan3D-2.1 imports Blender only to convert OBJ, needs its own torchvision fix, setuptools 69 and its inpaint module named for the venv's Python; TRELLIS needs libEGL and libusb for open3d, ninja on PATH and a shim for xformers 0.0.28; flash-attn needs psutil; TripoSG's `diso` must build against the installed PyTorch and an unpinned `peft` pulls a new PyTorch into the venv.
