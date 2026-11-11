import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'src/migrations/**',
      'src/payload-types.ts',
      'private-storage/**',
      'data/**',
    ],
  },
]

export default eslintConfig
