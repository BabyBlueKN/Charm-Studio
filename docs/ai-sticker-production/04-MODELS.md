# Provisional model comparison

No benchmarks or procurement recommendation. GB below are experimental VRAM budgets for one job, not measured minima. Resolution, attention backend, tiling and offload matter. Windows paths and remote Linux CUDA are proposed test environments. Recheck exact weights, dependencies, distribution and commercial rights before use.

|Task and candidate|Licence signal|Trial GB and host|Failure to measure|
|---|---|---|---|
|Understanding [Qwen2.5 VL 7B](https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct)|Apache 2.0|16–24 BF16, WSL2 or Linux GPU|missed objects and wrong size binding|
|Prompt segmentation [SAM 2](https://github.com/facebookresearch/sam2)|Apache 2.0 checkpoints|4–8 small, WSL2 or remote|adjacent icing and lost holes|
|Removal and matting [rembg](https://github.com/danielgatis/rembg) with U2Net and alpha refinement|MIT tool, clear checkpoint separately|CPU or 2–4, Windows ONNX or server|fringe on dark and light stock|
|[BRIA RMBG 2](https://huggingface.co/briaai/RMBG-2.0)|CC BY-NC, exclude absent commercial grant|6–8 Linux GPU|fine edges|
|Local fill [LaMa ONNX](https://github.com/opencv/opencv_zoo/tree/main/models/inpainting_lama)|Apache 2.0 directory|CPU or 2–4, Windows or server|repeated texture and missing structure|
|[FLUX Fill dev](https://huggingface.co/black-forest-labs/FLUX.1-Fill-dev)|noncommercial model, hold|32–48+ Linux with offload|invented details|
|Instruction edits [Qwen Image Edit](https://huggingface.co/Qwen/Qwen-Image-Edit)|Apache 2.0|48–80 remote or offload trial in WSL2|identity drift and spelling|
|[Real ESRGAN](https://github.com/xinntao/Real-ESRGAN)|BSD-3 code, verify weights|2–6 tiled Windows or remote|invented strokes versus native|
|OCR [Tesseract eng and vie](https://github.com/tesseract-ocr/tessdata)|Apache 2.0|CPU Windows or server|accent and digit errors|

Start with click masks and local matting before generation. Compare manual transcription and deterministic typography against OCR, with NFC comparison and explicit proof of every name. Never accept generated lettering on confidence alone. Optional ComfyUI server would need pinned workflows and audited nodes. Do not load user-supplied executable nodes.
