## Changelog

### 2026-12-22 Picture to 3D: a hung job removes its Pod

- A job over the time limit now removes the Pod, with the same retries as an idle Pod, and the gateway exits only if RunPod does not remove it. Before, it exited at once, and RunPod could restart the container, reinstall and keep billing. The gateway's notes, the runbook and the earlier change entry now say that a restart is possible after an exit and that the Pod's `stopAt` is the last stop.

## Test results

### 2026-12-22 Picture to 3D: a hung job removes its Pod

- `workers/image-to-3d/test_server.py` 25 tests (a job over the limit fails and removes the Pod without exiting, with a retry; it exits only after every removal try failed). Pass. No RunPod run.
