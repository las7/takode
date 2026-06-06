import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'eval/.work/**', 'coverage/**'],
  },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    rules: {
      // STDOUT DISCIPLINE: stdout is the MCP JSON-RPC channel. Never write to it.
      // console.error / console.warn go to stderr and are allowed as a backstop;
      // all intentional logging must go through src/util/log.ts.
      'no-console': ['error', { allow: ['error', 'warn'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Tests and the logger itself may use the console directly.
    files: ['src/util/log.ts', 'src/**/*.test.ts', 'test/**/*.ts'],
    rules: {
      'no-console': 'off',
    },
  },
);
