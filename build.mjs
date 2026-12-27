import { build } from 'esbuild'
import fs from 'node:fs'
const opts = {
  bundle: true,
  minify: true,
  target: 'chrome115',
  legalComments: 'eof',
  format: 'iife',
  logLevel: 'warning',
}
if (fs.existsSync('src/viewer.js'))
  await build({ ...opts, entryPoints: ['src/viewer.js'], outfile: 'viewer.js' })
await build({ ...opts, entryPoints: ['src/app.js'], outfile: 'studio.js' })
