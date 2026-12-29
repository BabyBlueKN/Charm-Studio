import base from '../playwright.config';

/** Records the short clips of the tools: `npm run clips`. It is no test, so it is not among them. */
export default { ...base, testDir: '.', testMatch: ['record.ts'], outputDir: '../node_modules/.cache/clips', timeout: 400_000, use: { ...base.use, actionTimeout: 20_000, screenshot: 'only-on-failure' as const } };
