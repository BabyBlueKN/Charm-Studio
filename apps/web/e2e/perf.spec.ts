import { expect, test } from '@playwright/test';

// Performance benchmark (not a pass/fail gate). Run headed so the GPU and timers are real:
//   $env:PERF='1'; npx playwright test perf --headed   (from apps/web)
// Results are printed as JSON and recorded by hand in docs/TEST_RESULTS.md.
test.skip(!process.env.PERF, 'set PERF=1 to run the benchmark');

test('50-object scene: evaluation, orbit FPS, edit latency', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const result = await page.evaluate(async () => {
    type W = {
      docStore: { project: { rootIds: string[]; nodes: Record<string, { transform: { position: number[] }; params: Record<string, number> }> } };
      kernel: { whenIdle: () => Promise<void> };
      actions: { viewFrom: (d: number[]) => void };
      commands: Record<string, (...a: unknown[]) => unknown>;
      viewport: { benchmarkOrbit: (ms: number) => Promise<unknown> };
    };
    const w = (window as unknown as { __charmStudio: W }).__charmStudio;
    const c = w.commands;
    const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const kinds = ['box', 'roundedBox', 'cylinder', 'tube', 'sphere', 'cone', 'pyramid', 'torus', 'wedge', 'polygon'];
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) c.addPrimitive!(w.docStore, kinds[i % 10], { offset: [(i % 10) * 30 - 135, Math.floor(i / 10) * 30 - 60, 0] });
    await w.kernel.whenIdle();
    const coldEvalMs = performance.now() - t0;
    w.actions.viewFrom([1, -1.4, 1]);
    await new Promise((r) => setTimeout(r, 500));
    const orbit = await w.viewport.benchmarkOrbit(5000);
    // Display refresh baseline: rAF interval with nothing to draw.
    const idleFrames: number[] = [];
    await new Promise<void>((res) => {
      let last = 0;
      const tick = (t: number) => {
        if (last) idleFrames.push(t - last);
        last = t;
        if (idleFrames.length < 60) requestAnimationFrame(tick);
        else res();
      };
      requestAnimationFrame(tick);
    });
    const refreshHz = Math.round(1000 / (idleFrames.reduce((s, x) => s + x, 0) / idleFrames.length));
    const id = w.docStore.project.rootIds[7]!; // a torus
    const move: number[] = [];
    for (let k = 0; k < 15; k++) {
      const t = w.docStore.project.nodes[id]!.transform;
      const s = performance.now();
      c.setTransform!(w.docStore, id, { ...t, position: [t.position[0]! + 1, t.position[1], t.position[2]] });
      await w.kernel.whenIdle();
      await frames();
      move.push(performance.now() - s);
    }
    const param: number[] = [];
    for (let k = 0; k < 10; k++) {
      const n = w.docStore.project.nodes[id]!;
      const s = performance.now();
      c.setParams!(w.docStore, id, { ...n.params, majorRadius: 15 + k * 0.25 });
      await w.kernel.whenIdle();
      await frames();
      param.push(performance.now() - s);
    }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      objects: 50,
      coldEvalMs: Math.round(coldEvalMs),
      orbit,
      refreshHz,
      moveToFrameMs: { median: Math.round(med(move)), max: Math.round(Math.max(...move)) },
      paramEditToFrameMs: { median: Math.round(med(param)), max: Math.round(Math.max(...param)) },
      viewport: [innerWidth, innerHeight, devicePixelRatio],
      gpu: ext && gl ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
    };
  });
  console.log('PERF ' + JSON.stringify(result));
});

test('large scene and photorealistic sampling', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await expect(page.getByTestId('kernel-status')).toContainText('Kernel ready', { timeout: 60_000 });
  const result = await page.evaluate(async () => {
    type W = {
      docStore: unknown;
      kernel: { whenIdle: () => Promise<void> };
      actions: { viewFrom: (d: number[]) => void; setRenderMode: (m: string) => void };
      commands: Record<string, (...a: unknown[]) => unknown>;
      viewport: { benchmarkOrbit: (ms: number) => Promise<{ fps: number; avgMs: number; p95Ms: number; triangles: number }>; photoreal: { samples: number; done: boolean }; takePicture: () => void; setPhotoreal: (s: unknown) => void };
    };
    const w = (window as unknown as { __charmStudio: W }).__charmStudio;
    const kinds = ['box', 'roundedBox', 'cylinder', 'tube', 'sphere', 'cone', 'pyramid', 'torus', 'wedge', 'polygon'];
    const out: Record<string, unknown> = {};
    let n = 0;
    for (const target of [50, 200, 500]) {
      const t0 = performance.now();
      for (; n < target; n++) w.commands.addPrimitive!(w.docStore, kinds[n % 10], { offset: [(n % 25) * 30 - 360, Math.floor(n / 25) * 30 - 300, 0] });
      await w.kernel.whenIdle();
      const evalMs = Math.round(performance.now() - t0);
      w.actions.viewFrom([1, -1.4, 1]);
      await new Promise((r) => setTimeout(r, 500));
      const r: Record<string, unknown> = { evalMs };
      for (const mode of ['performance', 'quality']) {
        w.actions.setRenderMode(mode);
        await w.kernel.whenIdle();
        await new Promise((res) => setTimeout(res, 500));
        const o = await w.viewport.benchmarkOrbit(4000);
        r[mode] = { fps: +o.fps.toFixed(1), p95Ms: +o.p95Ms.toFixed(1), triangles: o.triangles };
      }
      w.actions.setRenderMode('photoreal');
      w.viewport.setPhotoreal({ samples: 256 });
      w.viewport.takePicture();
      const s0 = performance.now();
      while (!w.viewport.photoreal.done && performance.now() - s0 < 120_000) await new Promise((res) => setTimeout(res, 50));
      r.photoreal256 = { seconds: +((performance.now() - s0) / 1000).toFixed(1), samples: w.viewport.photoreal.samples };
      w.actions.setRenderMode('quality');
      out[target] = r;
    }
    return { ...out, viewport: [innerWidth, innerHeight, devicePixelRatio] };
  });
  console.log('PERF9 ' + JSON.stringify(result));
});
