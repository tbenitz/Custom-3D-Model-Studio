import { resource } from './resources.js'
import { gunzipSync, unzipSync } from 'fflate'
import groups from './manifest.json'
import { TextureLoader, SRGBColorSpace, NoColorSpace } from 'three'
const bytes = new Map(),
  assets = new Map(),
  pending = new Map(),
  address = {}
for (const [bank, [, keys]] of Object.entries(groups)) for (const k of keys) address[k] = bank
const load = new TextureLoader(),
  thumbs = {}
export function openBank(bank) {
  if (!groups[bank]) throw Error('Missing asset bank ' + bank)
  if (!pending.has(bank)) {
    const [len, keys] = groups[bank]
    const task = Promise.all(
      Array.from({ length: len }, async (_, i) => {
        let path = 'assets/' + bank + i + '.bin'
        const r = await resource(path)
        return r.blob()
      }),
    )
      .then(async (chunks) => {
        const data = new Uint8Array(await new Blob(chunks).arrayBuffer())
        if (!keys.length) {
          pending.delete(bank)
          return gunzipSync(data)
        }
        for (const [name, value] of Object.entries(unzipSync(data))) bytes.set(name, value)
      })
      .catch((e) => {
        pending.delete(bank)
        throw e
      })
    pending.set(bank, task)
  }
  return pending.get(bank)
}
export function available(k) {
  return !!address[k]
}
export async function preload(list) {
  await Promise.all([...new Set(list.map((f) => address[f]).filter(Boolean))].map(openBank))
}
export async function modelData(key) {
  let fs
  try {
    fs = await navigator.storage.getDirectory()
    const f = await fs.getFileHandle('anima-' + key + '-1')
    return new Uint8Array(await (await f.getFile()).arrayBuffer())
  } catch {}
  const data = await openBank(key)
  if (fs)
    try {
      const h = await fs.getFileHandle('anima-' + key + '-1', { create: true })
      const w = await h.createWritable()
      await w.write(data)
      await w.close()
    } catch {}
  return data
}
export async function clearModels() {
  try {
    let fs = await navigator.storage.getDirectory()
    for await (let name of fs.keys()) if (name.startsWith('anima-')) await fs.removeEntry(name)
  } catch {}
}
export function get(id) {
  if (assets.has(id)) return assets.get(id)
  const blob = bytes.get(id + '.gz')
  if (!blob) return
  const data = gunzipSync(blob),
    n = new DataView(data.buffer, data.byteOffset).getUint32(0, true)
  const [meta, layout] = JSON.parse(new TextDecoder().decode(data.subarray(4, n + 4))),
    item = { meta }
  for (const [key, [format, offset, count]] of Object.entries(layout)) {
    const Type = { '<u2': Uint16Array, '<i2': Int16Array, '|u1': Uint8Array, '<f4': Float32Array }[format]
    item[key] = new Type(data.buffer, data.byteOffset + 4 + n + offset, count)
  }
  assets.set(id, item)
  if (assets.size > 70)
    for (const key of assets.keys()) {
      if (key !== 'body' && key !== 'targets') {
        assets.delete(key)
        break
      }
    }
  return item
}
export async function blobURL(key) {
  if (thumbs[key]) return thumbs[key]
  if (!available(key)) return ''
  await preload([key])
  return (thumbs[key] ??= URL.createObjectURL(new Blob([bytes.get(key)], { type: 'image/webp' })))
}
const cache = new Map()
export async function texture(key) {
  if (!key || (!key.startsWith('data:') && !available(key + '.webp'))) return null
  if (cache.has(key)) return cache.get(key)
  let p = (async () => {
    const tex = await load.loadAsync(key.startsWith('data:') ? key : await blobURL(key + '.webp'))
    tex.colorSpace = key.endsWith('_normal') ? NoColorSpace : SRGBColorSpace
    tex.anisotropy = 4
    return tex
  })()
  cache.set(key, p)
  return p
}
export function trim(used) {
  if (cache.size <= 24) return
  for (let [key, p] of cache)
    if (!used.has(key) && cache.size > 18) {
      p.then((t) => t.dispose())
      cache.delete(key)
    }
}
