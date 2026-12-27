// Run after build.mjs. All paths here are relative to the repository root.
import fs from 'node:fs'
import path from 'node:path'
const out = path.resolve(process.argv[2] || 'dist/ANIMA-Offline.html')
fs.mkdirSync(path.dirname(out), { recursive: true })
const read = (name) => fs.readFileSync(name, 'utf8')
const encoded = (name) => fs.readFileSync(name).toString('base64')
const css = read('studio.css').replace(
  'assets/inter.woff2',
  () => 'data:font/woff2;base64,' + encoded('assets/inter.woff2'),
)
const html = read('index.html').replace(
  '<link rel="stylesheet" href="studio.css">',
  () => '<style>' + css + '</style>',
)
const [head, tail] = html.split('<script defer src="studio.js"></script>')
if (!tail) throw Error('index.html no longer has the studio entry point')
const packs = fs
  .readdirSync('assets')
  .filter((f) => f !== 'inter.woff2')
  .sort()
  .map((f) => 'assets/' + f)
fs.writeFileSync(out, head)
for (const p of [...packs, 'NOTICES.txt', 'audio-worker.js', 'viewer.js']) {
  fs.appendFileSync(
    out,
    '<script type="application/octet-stream" id="pack-' + p + '">' + encoded(p) + '</script>\n',
  )
}
// A data URL preserves the exact compiled code, including string literals
// for the separate animated viewer that contain closing HTML tags.
fs.appendFileSync(
  out,
  '<script src="data:text/javascript;base64,' + encoded('studio.js') + '"></script>' + tail,
)
console.log('Built', out, '(' + Math.round(fs.statSync(out).size / 1048576) + ' MiB)')
