import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Regression: direct RunPod mode was blocked because connect-src only allowed 'self'.
// Fake-fetch tests cannot see the browser's CSP, so check the policy text itself.
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const config = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
const runpod = ['https://api.runpod.ai', 'https://*.proxy.runpod.net'];

describe('content security policy for remote GPU', () => {
  it('lets the development page reach RunPod Serverless and Pod gateways', () => {
    const connect = /connect-src ([^;"]+)/.exec(html)?.[1] ?? '';
    for (const origin of runpod) expect(connect.split(' ')).toContain(origin);
  });
  it('keeps the RunPod origins, and only those remote origins, in the production policy', () => {
    const production = /return html\.replace\(dev, "connect-src ([^"]+)"\)/.exec(config)?.[1] ?? '';
    expect(production.split(' ').sort()).toEqual(["'self'", ...runpod].sort());
  });
});
