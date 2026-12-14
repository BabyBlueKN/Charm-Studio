// Lint configuration. Module boundaries (docs/ARCHITECTURE.md §3) are enforced here: a package
// may import only the @charm-studio packages listed in its package.json, and only `render` and the app
// may import Three.js; only the app may import React.
import { readdirSync, readFileSync } from 'node:fs';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const ALL = readdirSync('packages').map((d) => `@charm-studio/${d}`);

function boundaries(dir) {
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const own = new Set(Object.keys(pkg.dependencies ?? {}));
  const forbidden = ALL.filter((p) => p !== pkg.name && !own.has(p));
  const patterns = [
    ...forbidden.map((p) => ({ group: [p, `${p}/*`], message: `${pkg.name} does not depend on ${p} (docs/ARCHITECTURE.md §3).` })),
    { group: ['../../packages/*', '../../../packages/*', '**/packages/*/src/*'], message: 'Import other packages by name, not by path.' },
  ];
  if (!dir.startsWith('apps/')) patterns.push({ group: ['react', 'react-dom', 'react/*'], message: 'Only the app uses React.' });
  if (!['packages/render', 'apps/web'].includes(dir)) patterns.push({ group: ['three', 'three/*'], message: 'Only render and the app use Three.js.' });
  // Tests may use other packages to build fixtures.
  return { files: [`${dir}/src/**/*.{ts,tsx}`], ignores: ['**/*.test.ts', '**/*.test.tsx'], rules: { 'no-restricted-imports': ['error', { patterns }] } };
}

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', 'tools/**/out/**', 'tools/validate/.venv/**', 'apps/web/test-results/**', 'apps/web/playwright-report/**', '**/*.js', '**/*.mjs'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-constant-condition': ['error', { checkLoops: false }],
      '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
      'prefer-const': ['error', { destructuring: 'all' }],
    },
  },
  { files: ['apps/web/src/**/*.tsx', 'apps/web/src/**/*.ts'], plugins: { 'react-hooks': reactHooks }, rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' } },
  ...readdirSync('packages').map((d) => boundaries(`packages/${d}`)),
  boundaries('apps/web'),
);
