/** Shared rules for the API and the packages. The web app has its own (apps/web/.eslintrc.json). */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: { node: true, es2022: true },
  ignorePatterns: ['dist', 'node_modules', 'coverage', '*.js', '*.mjs', '*.cjs'],
  rules: {
    // TypeScript already reports unknown names, and it understands types.
    'no-undef': 'off',
    // Records from the database and from imports are loosely typed in many places.
    '@typescript-eslint/no-explicit-any': 'off',
    // Express.Request is extended through a namespace.
    '@typescript-eslint/no-namespace': 'off',
    // TypeScript reports a variable read before it is set, which is what this rule guards against.
    'no-case-declarations': 'off',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
  },
};
