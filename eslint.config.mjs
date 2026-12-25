// The linter: real mistakes only (unused or undefined names, unreachable code…), no style rules.
// What it can't know (old TV browsers, colours, brand names) is checked by npm test.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'test-results/', 'playwright-report/', 'app/data/'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['error', { caughtErrors: 'none' }], // ES2017 has no `catch {}` without a name
      'no-useless-escape': 'off', // style: `\/` in a character class does no harm
      'no-useless-assignment': 'off', // style: `var x = null` before a try
      'no-regex-spaces': 'off', // style: the workflow tests match indentation
    },
  },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    // Runs on the TV: ES2017, classic scripts that share one global, App.
    files: ['app/**/*.js', 'platforms/*/platform.js', 'tools/radio-test/page/*.js'],
    languageOptions: { ecmaVersion: 2017, sourceType: 'script', globals: { ...globals.browser, App: 'readonly' } },
  },
  {
    // Runs on the computer. The tests also hand functions to the browser, so they know its names too.
    files: ['**/*.mjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } },
  },
  { files: ['e2e/**/*.mjs'], rules: { 'no-empty-pattern': 'off' } }, // Playwright wants `{}` for a fixture that uses none
  { files: ['test/**/*.mjs'], rules: { 'no-misleading-character-class': 'off' } }, // they look for emoji parts on purpose
  { files: ['e2e/**/*.mjs', 'scripts/screenshots.mjs', 'scripts/screenshots/**/*.mjs'], languageOptions: { globals: { ...globals.browser, App: 'readonly' } } },
];
