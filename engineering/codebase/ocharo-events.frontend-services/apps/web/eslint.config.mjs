import js from '@eslint/js';
import vue from 'eslint-plugin-vue';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** What each layer may not import: the layers above it. */
const layersAbove = {
  domain: ['bootstrap', 'application', 'integration', 'presentation'],
  integration: ['bootstrap', 'application', 'presentation'],
  application: ['bootstrap', 'presentation'],
  presentation: ['bootstrap', 'integration'],
};
/** The domain slices; none imports another, and `common/` imports none. */
const slices = ['delivery', 'events', 'reminders'];

function boundary(files, folders) {
  const patterns = folders.flatMap((folder) => [`**/${folder}`, `**/${folder}/**`]);
  return { files, rules: { 'no-restricted-imports': ['error', { patterns }] } };
}
const boundaries = Object.entries(layersAbove).flatMap(([layer, above]) => [
  boundary([`src/${layer}/**/*.{ts,vue}`], above),
  boundary([`src/${layer}/common/**/*.{ts,vue}`], [...above, ...slices]),
  ...slices.map((slice) =>
    boundary([`src/${layer}/${slice}/**/*.{ts,vue}`], [...above, ...slices.filter((other) => other !== slice)]),
  ),
]);

export default [
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', '**/.local/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.{ts,vue}'],
    languageOptions: {
      globals: { ...globals.browser, __APP_VERSION__: 'readonly' },
      parserOptions: { parser: tseslint.parser },
    },
    rules: {
      // Prettier owns formatting; keep eslint-plugin-vue to correctness rules.
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/multiline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/html-closing-bracket-newline': 'off',
      'vue/html-indent': 'off',
      'vue/first-attribute-linebreak': 'off',
    },
  },
  { files: ['*.mjs', 'scripts/**/*.mjs', '*config.ts'], languageOptions: { globals: globals.node } },
  ...boundaries,
];
