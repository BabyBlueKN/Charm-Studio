## Changelog

### Print: the camera picture of the A1

- In the opened list of the printers on the Print page (off by default, docs/DEPLOYMENT.md): what the camera of an A1 or P1 sees, new every two seconds, only while somebody looks. No picture is saved. The X2D sends video and is not shown yet.

## Test results

### The camera of a printer at home, 2026-12-29

- `tools/camera.test.ts` (5), against a pretended camera: the newest picture, a camera with another certificate, one that hangs up, who may ask, pictures in pieces. Browser: in the first test of `apps/web/e2e/printer-link.spec.ts`.
- Not tried with a real camera. That a real one shows the same certificate as its printer is not known.
