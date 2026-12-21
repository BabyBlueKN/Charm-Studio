# Model comparison (not part of the worker)

Scripts that install other open image-to-3D models next to the worker on the same Pod and run each
on one picture, for the comparison in docs/research/IMAGE_TO_3D.md. Start the Pod with
`CHARM_PRELOAD=0` (the gateway keeps the GPU free) and `CHARM_BOX=/workspace/charm-image-to-3d/box`
(the gateway's `PUT/GET /box/<name>` moves the picture in and the models out), then run
`bash run-all.sh <picture name>` detached and read `compare/run-all.log`.

| Script | Model | Licence notes |
|---|---|---|
| `install-hunyuan21.sh`, `run_hunyuan21.py` | Hunyuan3D-2.1 shape + PBR paint | Tencent 2.1 community licence; not EU, UK, South Korea |
| `install-trellis2.sh`, `run_trellis2.py`, `cutout.py` | TRELLIS.2-4B | MIT; DINOv3 is gated by Meta (needs `HF_TOKEN` from an account let into the Hugging Face repo); nvdiffrast non-commercial; its BRIA RMBG-2.0 remover (non-commercial) is stubbed and `cutout.py` cuts the picture out with rembg first |
| `install-trellis.sh`, `run_trellis.py` | TRELLIS-image-large (v1) | MIT; nvdiffrast and the Gaussian rasteriser non-commercial |
| `install-triposg.sh`, `run_triposg.py`, `paint_hunyuan2.py` | TripoSG shape painted by Hunyuan3D-2 full paint | MIT shape; Tencent 2.0 licence paint |

The owner's pictures and the resulting models stay on the Pod and in Claude's scratchpad, never in the repo.

## TRELLIS.2 without reinstalling

`trellis2-pack.sh <picture>` (once, with `HF_TOKEN` for DINOv3) builds TRELLIS.2, checks one run and saves the install as one archive on the global volume mounted at `/gv`. Later Pods: create with the global volume at `/gv`, `CHARM_GATEWAY_ONLY=1` and `CHARM_BOX`, then `trellis2-restore.sh` and `trellis2-run.sh <picture>` (offline, no token). The archive holds non-commercial and gated parts: it stays private to the owner's RunPod account.
