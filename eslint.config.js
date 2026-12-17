const tseslint = require('typescript-eslint');

const pureTypeScript = (forbiddenLayers) => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          // Only relative paths and Node built-in modules are allowed.
          regex: '^(?!\\.|node:)',
          message: 'Domain and application must not depend on external libraries.',
        },
        { group: forbiddenLayers, message: 'Dependencies must point towards the domain.' },
      ],
    },
  ],
});

module.exports = tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: pureTypeScript(['**/application/**', '**/infrastructure/**']),
  },
  {
    files: ['src/application/**/*.ts'],
    rules: pureTypeScript(['**/infrastructure/**']),
  },
);
