// Load the same JSON, TS and JS modules as the browser bundle.
import { build } from 'esbuild'
import { mkdtemp, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const tmp = await mkdtemp('tests/.bundle-')
try {
  const entry = tmp + '/test.mjs'
  await build({
    entryPoints: ['tests/motion.js'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: entry,
  })
  await import(pathToFileURL(entry))
} finally {
  await rm(tmp, { recursive: true, force: true })
}
