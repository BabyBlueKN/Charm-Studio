# RunPod and provisional remote inference setup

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
4. Expose only the gateway through authenticated HTTPS on a private network. Configure CORS for the exact Studio origin, POST, OPTIONS, Authorization and Idempotency-Key. Issue a short-lived bearer token per endpoint. Keep upstream vendor keys on the gateway when using a cloud proxy. Verify refusal, timeout, disconnect cleanup and that logs contain no artwork or tokens.
5. Open Providers for the current job. Enable remote processing only with permission. Set the full URL and token, then choose a first route and optional fallback for each operation. Begin with a synthetic masked square. Verify returned model and revision, inferred overlay, outside changes, actual dimensions and reopening. Test each fallback separately before permitting any customer content. Leave OCR on mock to avoid uploading locally rendered lettering.

No server, model, GPU performance, vendor retention behaviour or licence clearance has been validated in this phase.

## RunPod Serverless · primary

Use a queue-based endpoint and a private pinned Linux container. Start with one worker per endpoint and zero minimum active workers. Set an execution timeout and TTL long enough for queueing, model loading and processing. The client's 15-minute wall clock includes cold start and polling. It cannot extend the endpoint's own limits. See [RunPod requests](https://docs.runpod.io/serverless/endpoints/send-requests), [overview](https://docs.runpod.io/serverless/overview) and [pricing](https://docs.runpod.io/serverless/pricing).

Recommended layout is separate editing and image-to-3D endpoints on the same account, sharing immutable weights where possible. This isolates model residency, cold starts and capacity. Start editing trials on a 48 GB tier such as L40S, increasing to 80 GB for larger pipelines. Trial image-to-3D at 48–80 GB with separate mesh/texture peak measurements. Use 8–16 GB for tiled upscale if available or share the edit endpoint. Test OCR on CPU first. These are planning estimates only. Image-to-3D has since been chosen and measured once (Hunyuan3D-2 on a 48 GB A40 Pod with a private gateway, because the owner has no RunPod key): see [IMAGE_TO_3D](../research/IMAGE_TO_3D.md). No repair pipeline is included.

Alternatively use one large multi-workload endpoint and dispatch by input.task. Serialize GPU work, unload inactive models and reject unsupported memory requirements. The shared queue defaults to one active request per endpoint. Higher numeric priority starts first among waiting jobs in a client instance. Web Locks serialize across same-origin workers when available, with browser lock ordering across contexts. Set server limits too. Separate clients cannot coordinate globally. The future 3D caller supplies its own payload and image-to-3d descriptor to runPod.

Attach a private network volume to both endpoints in a compatible location. Verify the mount inside each runtime. Use a configurable weights root such as /runpod-volume/models with shared/, stickers/ and image-to-3d/ subdirectories keyed by immutable digest. One administrative writer stages and verifies weights. Workers read only, use ephemeral job directories for images and meshes, and delete on completion. Never place user data or keys in the model cache.

In Providers choose RunPod Serverless, set the default endpoint ID, optional workload overrides and rate in USD per second. Select runpod for the desired capabilities. Direct mode uses a local in-memory bearer key. Use only on a trusted local installation where network policy and CORS permit. Hosted mode uses the proxy below. Test synthetic artwork before customer data. For completed jobs, usage contains executionMs, delayMs and estimatedUSD = executionTime × rate / 1000. Enter a rate before relying on estimates. Delay is shown separately. Startup, idle, retries, storage and other charges can differ from the estimate. Flex capacity can scale to zero after idle time. Active workers and persistent Pods can continue costing money during idle time. Review billing and stop unused compute.

## Wire contract

Direct base https://api.runpod.ai/v2/{endpoint}/. POST run with JSON below, using a fresh UUID as Idempotency-Key and input.idempotencyKey. GET status/{id} after 1 second then multiply delay by 1.6 up to 10 seconds while IN_QUEUE or IN_PROGRESS. COMPLETED returns output. FAILED, TIMED_OUT and CANCELLED are terminal. On abort or timeout POST cancel/{id} if an ID was received. Cancellation is best effort. A lost submission response or tab closure may leave work running. Check the queue before manual resubmission. Only explicitly short operations may opt into runsync, with the same polling fallback. Studio uses run.

```json
{"input":{"workload":"sticker-edit","task":"sticker-edit","vramGB":4,"priority":2,"idempotencyKey":"<uuid>","payload":{"version":1,"capability":"inpaint","width":2,"height":1,"params":{"mode":"B","seed":1,"prompt":"restore edge"},"rgba":["<base64>"],"mask":["<base64>"]}}}
```

Each array encodes a raw DEFLATE stream in consecutive 12,288-byte chunks, base64 independently with padding only on the last chunk. Decoded bytes follow [HTTP v1](08-PROVIDERS.md). Assume a conservative 9,000,000-byte client ceiling on the **entire UTF-8 JSON request**, including overhead, below an assumed 10 MB deployment budget. Verify effective limits on each deployment. Splitting a stream does not bypass the ceiling. Instead of both arrays the adapter accepts `"urls":{"rgba":"https://…","mask":"https://…"}` for short-lived signed GETs of raw bytes. The worker must restrict hosts, paths, lengths, redirects and lifetime. No storage adapter or URL issuer ships here. The UI uses inline input. Keep output within platform limits too. Very large results need a future storage return path or the binary Pod gateway.

All output objects include model and immutable revision strings and optional numeric confidence in [0,1]. Return refused true for policy denials. Image output rgba uses the same chunk encoding, no output mask. Dimensions are implied. The following fields extend the common JSON.

| capability | task and params | output example fields |
|---|---|---|
| segment | sticker-edit, mode segment | `{"rgba":["…"]}` same dimensions, alpha selection |
| matte | sticker-edit, mode matte | `{"rgba":["…"]}` same dimensions, soft alpha |
| inpaint | sticker-edit, mode B, prompt | `{"rgba":["…"]}` same dimensions, masked fill |
| edit | sticker-edit, mode D or C with scale 2 or 4 | `{"rgba":["…"]}` masked D or scaled whole C |
| generate | sticker-edit, mode E, blank input and prompt | `{"rgba":["…"]}` transparent design |
| upscale | sticker-upscale, mode upscale, scale 2 or 4 | `{"rgba":["…"]}` both axes multiplied |
| ocr | ocr, empty prompt | `{"text":"Mỹ Lệ","box":{"x":4,"y":2,"width":80,"height":24,"angle":0}}` pixel box and degrees |
| understand | sticker-edit, mode instructions, prompt and 1×1 dummy | `{"text":"[{\"kind\":\"extract\",\"count\":6}]"}` JSON string of validated tasks |

Example status response

```json
{"id":"job-1","status":"COMPLETED","delayTime":1500,"executionTime":2100,"output":{"model":"pinned-model","revision":"digest","confidence":0.94,"rgba":["<base64>"]}}
```

## handler.py skeleton for a private worker

Illustrative only. Supply reviewed implementations of deployment functions and pin the RunPod SDK in the server image. Validate sizes before allocating, bound decompression, check task/capability pairing, and enforce permission and retention independently of the client.

```python
import runpod
from deployment import validate, resolve_inputs, infer, encode_result, once, scratch

def handler(event):
    req = event["input"]
    validate(req)
    def process():
        with scratch() as private_dir:
            image, mask = resolve_inputs(req["payload"], private_dir)
            result = infer(req["task"], req["payload"]["capability"],
                           req["payload"]["params"], image, mask)
            return encode_result(result)
    return once(req["idempotencyKey"], req, process)

runpod.serverless.start({"handler": handler})
```

Use a durable atomic claim keyed by principal and UUID with payload digest comparison, bounded result retention and single-flight semantics. Worker deduplication alone cannot prevent duplicate platform billing.

## Hosted proxy and persistent Pods

Future Pages/Worker contract uses same-origin /api/gpu/{endpoint}/{run|runsync|status/id|cancel/id} with the same methods and JSON. Authenticate the session, validate origin and CSRF protections, allowlist endpoints, enforce per-user budgets and job ownership and add the server-side bearer secret only upstream. Reject redirects, arbitrary targets and client-supplied authorization. No keys reach the proxy-mode browser. The production policy is `connect-src 'self' https://api.runpod.ai https://*.proxy.runpod.net`: the two RunPod origins exist for direct mode and Pod gateways. Add no other remote origin; a hosted proxy needs only 'self'. Keep signed object URLs in worker inputs only. Return allowlisted status fields and output, with no account data, no caching or content logs.

Before forwarding a submission, atomically claim the UUID and digest. Replay the existing ID on retries, reject conflicting bodies and reconcile ambiguous upstream submissions without resubmitting. Never scope status or cancel deduplication to the submission alone. Client retries one transient proxy submission and one transient status read. Direct submission is never automatically replayed because native billing deduplication is unverified. No Worker, storage or server deployment is included.

For a persistent Pod run the [multipart gateway](08-PROVIDERS.md) on an exposed HTTPS proxy port. Copy its full proxy URL including the gateway path into remote-http or comfyui with a gateway bearer token separate from the RunPod key. Keep raw ComfyUI private. Verify size, timeout, auth and deletion policies, and shut down unused Pods.
