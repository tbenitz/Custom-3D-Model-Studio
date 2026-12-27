// Hosted builds stream asset packs. The portable edition carries exactly the
// same bytes in non-executable script elements, decoded only on first use.
const files = new Map()
function embedded(path, type) {
  if (files.has(path)) return files.get(path)
  const el = document.getElementById('pack-' + path)
  if (!el) return null
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(el.textContent)
    : Uint8Array.from(atob(el.textContent), (c) => c.charCodeAt(0))
  const blob = new Blob([bytes], { type })
  el.remove()
  files.set(path, blob)
  return blob
}
export function urlFor(path, type = 'text/javascript') {
  const file = embedded(path, type)
  if (!file) return new URL(path, document.baseURI).href
  return (file.url ??= URL.createObjectURL(file))
}
export async function resource(path) {
  const file = embedded(path, 'application/octet-stream')
  if (file) return new Response(file)
  const r = await fetch(path)
  if (!r.ok) throw Error('Could not load ' + path + ' (' + r.status + ')')
  return r
}
