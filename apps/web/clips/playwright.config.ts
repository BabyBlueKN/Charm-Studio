import base from '../playwright.config';

/** Records the short clips of the tools: `npm run clips`. It is no test, so it is not among them. */
export default { ...base, testDir: '.', testMatch: ['record.ts'], timeout: 600_000, use: { ...base.use, screenshot: 'only-on-failure' as const } };
