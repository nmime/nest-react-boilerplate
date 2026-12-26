import js from '@eslint/js';
import nx from '@nx/eslint-plugin';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const layers = (sourceTag, onlyDependOnLibsWithTags) => ({ sourceTag, onlyDependOnLibsWithTags });

export default defineConfig(
  globalIgnores(['**/dist/', '**/node_modules/', '**/coverage/', '**/playwright-report/', '**/test-results/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    plugins: { '@nx': nx },
    rules: {
      'max-lines': ['error', { max: 400, skipBlankLines: false, skipComments: false }],
      'no-console': 'error',
      'no-restricted-properties': [
        'error',
        { object: 'process', property: 'env', message: 'Read configuration through a config.ts file.' },
      ],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@nx/enforce-module-boundaries': [
        'error',
        {
          depConstraints: [
            layers('platform:common', ['platform:common']),
            layers('platform:backend', ['platform:common', 'platform:backend']),
            layers('platform:frontend', ['platform:common', 'platform:frontend']),
            layers('platform:app', ['platform:common']),
            layers('layer:common', ['layer:common']),
            layers('layer:platform', ['layer:common', 'layer:platform']),
            layers('layer:feature', ['layer:common', 'layer:platform', 'layer:feature']),
            layers('layer:app', ['layer:common', 'layer:platform', 'layer:feature']),
          ],
        },
      ],
    },
  },
  {
    // The few rules that need types and pay for it.
    files: ['**/src/**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
    },
  },
  {
    files: ['libs/frontend/**/*.{ts,tsx}', 'apps/{web,admin}/**/*.{ts,tsx}'],
    extends: [jsxA11y.flatConfigs.recommended, reactHooks.configs.flat.recommended],
  },
  {
    files: [
      '**/config.ts',
      '**/telemetry.ts',
      '**/*.config.{js,ts}',
      '**/*.spec.{ts,tsx}',
      '**/testing/**',
      'tools/**',
      'apps/backend/dev.ts',
      'apps/e2e/**',
    ],
    rules: { 'no-restricted-properties': 'off' },
  },
  {
    files: ['tools/**', 'apps/backend/dev.ts', 'apps/backend/src/cli/**'],
    rules: { 'no-console': 'off' },
  },
);
