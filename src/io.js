import { resource, urlFor } from './resources.js'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js'
import { waveform } from './voice.js'
import { V, Q, canvas } from './human.js'
import { evaluate, applyPose, prepare, recordSample } from './motion.js'
import { clamp } from './catalog.js'
const store = new Promise((resolve, reject) => {
  const req = indexedDB.open('ANIMA-Studio-1', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('work')
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
store.catch(() => {})
export async function db(method, ...args) {
  let base = await store
  return new Promise((resolve, reject) => {
    const tx = base.transaction('work', 'readwrite'),
      r = tx.objectStore('work')[method](...args)
    tx.oncomplete = () => resolve(r.result)
    tx.onabort = () => reject(tx.error)
    tx.onerror = () => reject(tx.error)
  })
}
export function download(name, data, type = 'application/octet-stream') {
  const a = document.createElement('a'),
    url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }))
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 45000)
}
export function dataURL(file) {
  return new Promise((ok, fail) => {
    const reader = new FileReader()
    reader.onload = () => ok(reader.result)
    reader.onerror = fail
    reader.readAsDataURL(file)
  })
}
export function json(name, data) {
  download(name, JSON.stringify(data), 'application/json')
}
export async function bake(h, a, p, duration, mode, fps, report) {
  const frames = Math.ceil(duration * fps) + 1
  if (frames > 60000) throw Error('Reduce the export duration or sample rate to 60,000 frames or fewer.')
  await prepare(a)
  const rotations = {},
    expressions = {},
    pos = [],
    times = []
  for (const n of h.names) rotations[n] = []
  for (const m of h.anim) expressions[m.name] = []
  for (let i = 0; i < frames; i++) {
    const t = Math.min(duration, i / fps),
      pose = evaluate(a, t, mode, p)
    applyPose(h, a, pose, t, 0, p, true)
    times.push(t)
    for (const [name, b] of Object.entries(h.bones)) rotations[name].push(...b.quaternion.toArray())
    for (const mesh of h.anim) expressions[mesh.name].push(...mesh.morphTargetInfluences)
    pos.push(...h.bones.Hips.position.toArray())
    if (i && i % 200 === 0) {
      report('Sampling frame ' + i + ' of ' + frames)
      await new Promise((r) => setTimeout(r, 0))
    }
  }
  const tracks = [new T.VectorKeyframeTrack('Hips.position', times, pos)]
  for (let [name, v] of Object.entries(rotations))
    tracks.push(new T.QuaternionKeyframeTrack(name + '.quaternion', times, v))
  for (let [name, v] of Object.entries(expressions))
    tracks.push(new T.NumberKeyframeTrack(name + '.morphTargetInfluences', times, v))
  return new T.AnimationClip('Performance', duration, tracks)
}
export function exportBVH(h, clip, fps) {
  const order = []
  function joint(b, depth) {
    order.push(b)
    const tabs = '  '.repeat(depth),
      offset = depth ? h.base[b.name] : V()
    let s =
      tabs +
      (depth ? 'JOINT ' : 'ROOT ') +
      b.name +
      '\n' +
      tabs +
      '{\n' +
      tabs +
      '  OFFSET ' +
      offset
        .toArray()
        .map((n) => (n * 100).toFixed(5))
        .join(' ') +
      '\n' +
      tabs +
      '  CHANNELS ' +
      (depth ? '3 ' : '6 Xposition Yposition Zposition ') +
      'Zrotation Xrotation Yrotation\n'
    const kids = b.children.filter((c) => c.isBone)
    for (let c of kids) s += joint(c, depth + 1)
    if (!kids.length)
      s += tabs + '  End Site\n' + tabs + '  {\n' + tabs + '    OFFSET 0 1 0\n' + tabs + '  }\n'
    return s + tabs + '}\n'
  }
  const pos = clip.tracks[0],
    count = pos.times.length
  let out =
    'HIERARCHY\n' +
    joint(h.bones.Hips, 0) +
    'MOTION\nFrames: ' +
    count +
    '\nFrame Time: ' +
    (1 / fps).toFixed(8) +
    '\n'
  const tracks = order.map((b) => clip.tracks.find((t) => t.name === b.name + '.quaternion'))
  const e = new T.Euler(),
    q = Q()
  for (let i = 0; i < count; i++) {
    const row = Array.from(pos.values.subarray(i * 3, i * 3 + 3), (x) => x * 100)
    for (const t of tracks) {
      e.setFromQuaternion(q.fromArray(t.values, i * 4), 'ZXY')
      row.push(...[e.z, e.x, e.y].map((x) => (x * 180) / Math.PI))
    }
    out += row.map((n) => n.toFixed(4)).join(' ') + '\n'
  }
  return out
}
export function exportObj(h) {
  const group = new T.Group()
  for (let [n, m] of Object.entries(h.meshes)) {
    const g = m.geometry.clone(),
      p = g.attributes.position,
      v = V()
    for (let i = 0; i < p.count; i++) {
      m.getVertexPosition(i, v)
      p.setXYZ(i, v.x, v.y, v.z)
    }
    g.computeVertexNormals()
    const o = new T.Mesh(g, m.material)
    o.name = n
    group.add(o)
  }
  let text = new OBJExporter().parse(group)
  group.children.forEach((m) => m.geometry.dispose())
  return text
}
export async function gltf(h, clip, bin) {
  const exportRoot = new T.Scene(),
    prior = []
  exportRoot.children = h.root.children.slice()
  for (const m of Object.values(h.meshes)) {
    const mat = m.material
    prior.push([m, mat])
    const copy = mat.clone()
    copy.bumpMap = null
    copy.alphaToCoverage = false
    copy.name = m.name + ' material'
    m.material = copy
  }
  try {
    return await new GLTFExporter().parseAsync(exportRoot, {
      animations: [clip],
      binary: bin,
      trs: true,
      maxTextureSize: 2048,
      onlyVisible: false,
    })
  } finally {
    for (const [m, mat] of prior) {
      m.material.dispose()
      m.material = mat
    }
  }
}
export async function viewer(bytes) {
  const [js, notes, uri] = await Promise.all([
    resource('viewer.js').then((r) => r.text()),
    resource('NOTICES.txt').then((r) => r.text()),
    dataURL(new Blob([bytes])),
  ])
  return (
    '<!doctype html><title>ANIMA • Character viewer</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#383943;overflow:hidden}button{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);border-radius:20px;font:15px system-ui;padding:10px 25px;color:#211b2a;border:0;background:#beafff;cursor:pointer}</style><button>Loading…</button><script type="text/plain" id="model">' +
    uri.split(',')[1] +
    '</script><script>' +
    js.replace(/<\/script/gi, '<\\/script') +
    '</script><script type="text/plain" id="notices">' +
    notes.replace(/<\/script/gi, '<\\/script') +
    '</script>'
  )
}
export async function loadAsset(file) {
  const local = new T.LoadingManager()
  local.setURLModifier((s) => {
    if (s.startsWith('blob:') || s.startsWith('data:')) return s
    throw Error('Use a file with embedded textures and buffers.')
  })
  let ext = file.name.split('.').at(-1).toLowerCase(),
    o,
    clips = []
  if (ext === 'obj') o = new OBJLoader().parse(await file.text())
  else if (ext === 'fbx') {
    o = new FBXLoader(local).parse(await file.arrayBuffer(), '')
    clips = o.animations
  } else if (ext === 'bvh') {
    const bvh = new BVHLoader().parse(await file.text())
    return { clip: bvh.clip }
  } else {
    let gl = await new GLTFLoader(local).parseAsync(await file.arrayBuffer(), '')
    o = gl.scene
    clips = gl.animations
  }
  const bounds = new T.Box3().setFromObject(o),
    scale = 1.72 / Math.max(bounds.getSize(V()).y, 0.001)
  const pivot = new T.Group()
  pivot.add(o)
  pivot.scale.setScalar(scale)
  pivot.position.copy(bounds.getCenter(V())).multiplyScalar(-scale)
  pivot.position.y = -bounds.min.y * scale
  const mixer = new T.AnimationMixer(o)
  if (clips.length) mixer.clipAction(clips[0]).play()
  return { pivot, mixer, clips }
}
export function importMotion(clip, h) {
  let keys = {},
    samples = clip.tracks.map((t) => [t, t.createInterpolant()])
  const valid = new Map(h.names.map((n) => [n.toLowerCase(), n]))
  for (let t = 0; t < clip.duration; t += 1 / 24) {
    let pose = {}
    for (const [tr, ip] of samples) {
      const name = tr.name.split('.')[0].replace(/^mixamorig[:_]?/i, ''),
        n = valid.get(name.toLowerCase())
      if (!n) continue
      const v = ip.evaluate(t)
      if (tr.name.endsWith('quaternion')) {
        const q = Q().fromArray(v)
        if (clip.name === 'animation' || clip.name === 'Performance')
          q.premultiply(h.pre[n].clone().invert()).multiply(h.align[n].clone().invert())
        pose[n] = new T.Euler().setFromQuaternion(q, 'YXZ').toArray().slice(0, 3)
      }
      if (n === 'Hips' && tr.name.endsWith('position'))
        pose.$ = V()
          .fromArray(v)
          .multiplyScalar(Math.abs(v[1]) > 5 ? 0.01 : 1)
          .sub(h.base.Hips)
          .toArray()
    }
    recordSample(keys, pose, t)
  }
  if (!Object.keys(keys).length) throw Error('No matching humanoid joint names were found.')
  return keys
}
export async function analyze(file) {
  const ctx = new AudioContext(),
    buf = await ctx.decodeAudioData(await file.arrayBuffer())
  await ctx.close()
  const arr = buf.getChannelData(0),
    peaks = waveform(arr)
  const worker = new Worker(urlFor('audio-worker.js'))
  const info = await new Promise((done, no) => {
    worker.onmessage = (e) => done(e.data)
    worker.onerror = no
    worker.postMessage({ samples: arr, rate: buf.sampleRate })
  })
  worker.terminate()
  return { ...info, src: await dataURL(file), name: file.name, peaks, duration: buf.duration, gain: 1 }
}
