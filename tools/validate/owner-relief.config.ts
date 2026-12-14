import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tools/validate/owner-relief.test.ts','tools/validate/composed-relief.test.ts'] } });
