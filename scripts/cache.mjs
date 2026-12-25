import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== 'sw.js')
  .map((f) => f.parentPath.slice(4) + '/' + f.name)
  .sort()
const template = readFileSync('scripts/worker.js', 'utf8')
const hash = createHash('sha256').update(template)
files.forEach((f) => hash.update(f).update(readFileSync('dist' + f)))
writeFileSync(
  'dist/sw.js',
  template.replace('VERSION', hash.digest('hex').slice(0, 16)).replace('ASSETS', JSON.stringify(files)),
)
