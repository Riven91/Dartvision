import ts from 'typescript-eslint'
export default [
  ...ts.configs.recommended,
  { rules: { 'no-empty': ['error', { allowEmptyCatch: true }] } },
]
