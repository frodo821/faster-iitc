import prettier from 'eslint-plugin-prettier';
import globals from 'globals';
import eslint from '@eslint/js';
import PrettierRecommended from 'eslint-plugin-prettier/recommended';
import tseslint from 'typescript-eslint';

export default [
  eslint.configs.recommended,
  PrettierRecommended,
  {
    ignores: [
      'eslint.config.js',
      'core/external/*.js',
      'plugins/external/*.js',
      '**/node_modules',
      '**/build',
      '**/mobile',
      '**/docs',
      '**/json_examples',
      '**/external',
    ],
  },
  {
    plugins: {
      prettier,
    },

    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.jquery,
        ...globals.greasemonkey,
      },

      ecmaVersion: 2024,
      sourceType: 'module',
    },

    rules: {
      eqeqeq: 'error',
      'spaced-comment': 'error',
      'no-unused-expressions': 'error',
    },
  },
  {
    files: ['plugins/*.js'],
    rules: {
      'no-unused-vars': ['error', { vars: 'all', varsIgnorePattern: '^setup|changelog$' }],
    },
  },
  {
    // build and check tools run in node
    files: ['tools/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  // TypeScript modules of core: the recommended rules of typescript-eslint, without type information
  ...tseslint.configs.recommended.map((config) => ({ ...config, files: ['**/*.ts'] })),
  {
    files: ['**/*.ts'],
    rules: {
      // core keeps members plugins read as `_name` and the like; unused arguments mark the shape of a callback
      '@typescript-eslint/no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
    },
  },
  {
    // setup and changelog of a plugin are read by the wrapper the build puts around it
    files: ['plugins/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^(setup|changelog)$' }],
    },
  },
];
