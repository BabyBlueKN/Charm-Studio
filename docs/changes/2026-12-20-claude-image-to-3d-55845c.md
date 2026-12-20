## Changelog

### 2026-12-20 Picture to 3D model on RunPod (research and worker)

- Research: `docs/research/IMAGE_TO_3D.md` compares Hunyuan3D-2, Hunyuan3D-2.1, TRELLIS.2, TRELLIS and Stable Fast 3D / SPAR3D by licence (personal, commercial, region), colours, VRAM, time and install, and chooses Hunyuan3D-2 turbo shape and paint (Tencent Hunyuan 3D 2.0 Community Licence: commercial use allowed, not licensed in the EU, UK or South Korea; GPU placed in the US).
- Route: a RunPod GPU Pod with a private gateway (`workers/image-to-3d/server.py`) behind RunPod's HTTPS proxy and a token made for that Pod, because the RunPod MCP tools cannot carry pictures or models and a Serverless endpoint's HTTPS API needs a RunPod API key the owner does not have. Claude starts and deletes the Pod through the MCP tools; the Pod also removes itself after 20 idle minutes and stops at a fixed time.
- Worker: `pipeline.py` (picture to GLB in metres, Y up, on the ground, at the asked height, so the 3D Editor opens it at real size with its colours), `server.py`, `handler.py` (same pipeline as a Serverless queue worker), `install.sh`, `start.sh` (stock `runpod/pytorch` image, no image build), `Dockerfile`.
- Client: `tools/image-to-3d.mjs` with `token`, `connect <pod> <token>` (kept in `~/.charm-studio/`, never in the repo) and `make <picture> <model.glb> [--height] [--faces] [--detail] [--seed] [--no-colour]`.
- Not in the app: an in-app button would need a RunPod key in the app or the hosted proxy; left out on purpose.

## Test results

### 2026-12-20 Picture to 3D model on RunPod

- `tools/image-to-3d.test.ts` (vitest, 6 tests): the client against a fake gateway: picture sent as base64 with options, polling, one download, wrong token, failed job, non-GLB answer, time-out, HTTPS-only and token rules, Pod address and options; and a box made by `workers/image-to-3d/make_fixture.py` with the worker's own `place()` and trimesh GLB export opens through `readModel` at 60.000 mm tall, standing on y = 0, with its picture and UVs. Pass.
- `workers/image-to-3d/test_server.py` (Python unittest, 5 tests, stand-in generator, no GPU): one model per job and downloaded once, every route needs the token, bad requests and pictures answered without internals, bounded options, idle state. Pass on Python 3.12.10.
- GPU run on a real picture: not done. The owner said go on 2026-12-20; `create-pod` (RTX 4090, Secure, US-IL-1, USD 0.89/h) was refused with 402 "Your account balance is too low to rent a pod" (balance USD 0, prepaid). Nothing was created or billed. Time and cost per model stay unmeasured until the account has credit.
