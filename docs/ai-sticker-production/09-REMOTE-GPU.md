# Provisional remote inference setup

Phase 5 must establish the actual minimum VRAM, quality, latency and costs. The lower bounds below are **proposed minimum trial allocations** for one request at a time. They assume tiling or CPU offload where needed. Do not purchase hardware on these estimates. Review the exact model card, weight files, code, redistribution terms and intended commercial use separately before deployment.

| Route | Candidate and licence signal | Trial GPU memory |
|---|---|---|
| OCR | [Tesseract eng + vie](https://github.com/tesseract-ocr/tessdata), Apache 2.0 language data | CPU, 0 GB |
| Matte | [rembg](https://github.com/danielgatis/rembg) with U2Net, MIT wrapper, check checkpoint separately | Small ONNX on CPU, 0 GB |
| Segment | [SAM 2 small](https://github.com/facebookresearch/sam2), Apache 2.0 checkpoint | 4–8 GB |
| Inpaint | [LaMa ONNX](https://github.com/opencv/opencv_zoo/tree/main/models/inpainting_lama), Apache 2.0 directory, check conversion provenance | 2–4 GB server |
| Edit or recreate | [Qwen Image Edit](https://huggingface.co/Qwen/Qwen-Image-Edit), Apache 2.0 model card | 48–80 GB server |
| Generate | [Qwen Image](https://huggingface.co/Qwen/Qwen-Image), Apache 2.0 model card | 48–80 GB server |
| Upscale | [Real ESRGAN](https://github.com/xinntao/Real-ESRGAN), BSD-3 code, check weights | 2–6 GB tiled server |
| Understand | [Qwen2.5 VL 7B](https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct), Apache 2.0 model card | 16–24 GB server |

## Bring up a private trial

1. Keep the 2 GB client on browser extraction and typography. Only consider small CPU OCR and matting services on that host. No weights ship with Charm. Use a separate Linux GPU host for generation, inpainting and edits. For Windows GPU servers use a dedicated WSL2 Linux environment or a tested native runtime. Check the assigned device and free memory with `nvidia-smi` inside the runtime. Checkpoint paths and service accounts belong on the server.
2. Isolate the service in a virtual environment or pinned container. Match the driver, CUDA runtime and model framework using the chosen model's installation guide. Pin the runtime and checkpoint hashes in a private deployment manifest. Test one synthetic input at low resolution. Measure peak VRAM before increasing the size.
3. Implement the [gateway contract](08-PROVIDERS.md) with an inference runner or a loopback-only ComfyUI service. This repository supplies the client. Install only reviewed operators. Resolve model revisions and graph files from a server allowlist. Disable arbitrary workflow submission, public queue access, third-party logging and image retention. Limit concurrency, bytes and execution time. Delete inputs, intermediates and outputs after response or disconnect.
4. Expose only the gateway through authenticated HTTPS on a private network. Configure CORS for the exact Studio origin, POST, OPTIONS and Authorization. Issue a short-lived bearer token per endpoint. Keep upstream vendor keys on the gateway when using a cloud proxy. Verify refusal, timeout, disconnect cleanup and that logs contain no artwork or tokens.
5. Open Providers for the current job. Enable remote processing only with permission. Set the full URL and token, then choose a first route and optional fallback for each operation. Begin with a synthetic masked square. Verify returned model and revision, inferred overlay, outside changes, actual dimensions and reopening. Test each fallback separately before permitting any customer content. Leave OCR on mock to avoid uploading locally rendered lettering.

No server, model, GPU performance, vendor retention behaviour or licence clearance has been validated in this phase.
