import * as T from 'three'
import { clamp, mix, digits, sides } from './catalog.js'
import { preload, texture, get, available, trim } from './bank.js'
import { eyeMotion } from './eye-motion.js'
import { random } from './surface.js'
import { computeCurvePointTangent, stepNormalBishopFrame } from './strandFrameMath.ts'
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  Q = () => new T.Quaternion()
const pi = Math.PI
export const quat = (x, y, z) => Q().setFromEuler(new T.Euler(x, y, z, 'YXZ'))
const inv = (q) => q.clone().invert(),
  attr = (arr, s) => new T.BufferAttribute(arr, s)
const temp = V()
export let body, targets, expressions, sliders
export async function initBase() {
  await preload(['targets.gz', 'body.gz'])
  body = get('body')
  targets = get('targets')
  // glTF uses the first bone as the common skeleton root. Preserve each
  // original influence when reordering the MPFB alphabetic bone table.
  const names = Object.keys(body.meta.bones),
    hip = names.indexOf('Hips')
  if (hip > 0) {
    const ordered = ['Hips', ...names.filter((n) => n !== 'Hips')]
    const map = names.map((n) => ordered.indexOf(n))
    body.bi = body.bi.map((i) => map[i])
    body.meta.bones = Object.fromEntries(ordered.map((n) => [n, body.meta.bones[n]]))
  }
  expressions = Object.keys(targets.meta).filter((k) => targets.meta[k][0] === 'faceunits')
  sliders = []
  const pairs = [
    ['incr', 'decr'],
    ['up', 'down'],
    ['out', 'in'],
    ['forward', 'backward'],
    ['convex', 'concave'],
    ['uncompress', 'compress'],
  ]
  for (let [key, [group]] of Object.entries(targets.meta)) {
    if (['faceunits', 'macrodetails'].includes(group)) continue
    let h = key.split('-'),
      suffix = h.pop(),
      match = pairs.find(([up, down]) => up === suffix || down === suffix)
    if (match && suffix !== match[0]) continue
    const prefix = match ? h.join('-') : key,
      minus = match && prefix + '-' + match[1]
    const name =
      prefix +
      (match && prefix.endsWith('-trans')
        ? { up: '-vertical', out: '-spacing', forward: '-depth' }[match[0]] || ''
        : '')
    sliders.push({ group, key: name, plus: key, minus: targets.meta[minus] ? minus : null })
  }
}
function apply(arr, name, weight) {
  if (!weight || !targets.meta[name]) return
  const [, off, n] = targets.meta[name],
    data = targets.values
  for (let i = off * 4; i < (off + n) * 4; i += 4) {
    let j = data[i] * 3
    arr[j] += data[i + 1] * weight * 0.0001
    arr[j + 1] += data[i + 2] * weight * 0.0001
    arr[j + 2] += data[i + 3] * weight * 0.0001
  }
}
export function shape(a) {
  const p = Float32Array.from(body.position, (x) => x / 30000)
  const age =
    a.age < 10
      ? [1 - (a.age - 1) / 9, (a.age - 1) / 9, 0, 0]
      : a.age < 25
        ? [0, (25 - a.age) / 15, (a.age - 10) / 15, 0]
        : [0, 0, 1 - clamp((a.age - 30) / 47), clamp((a.age - 30) / 47)]
  for (const [g, sex] of ['female', 'male'].entries()) {
    const w = g ? a.sex : 1 - a.sex
    for (const [i, stage] of ['baby', 'child', 'young', 'old'].entries())
      for (const [j, type] of ['caucasian', 'african', 'asian'].entries())
        apply(p, type + '-' + sex + '-' + stage, w * a.shape[j] * age[i])
    const k = 'universal-' + sex + '-young-'
    apply(
      p,
      k + (a.power > 0 ? 'max' : 'min') + 'muscle-averageweight',
      w * Math.abs(a.power) * clamp(a.age / 20),
    )
    apply(
      p,
      k + 'averagemuscle-' + (a.mass > 0 ? 'max' : 'min') + 'weight',
      w * Math.abs(a.mass) * clamp(a.age / 20),
    )
  }
  for (const s of sliders) {
    let val = a.morph[s.key]
    if (val) apply(p, val > 0 ? s.plus : s.minus, Math.abs(val) * clamp(a.age / 17, 0.3, 1))
  }
  let low = 20,
    high = -20
  for (let j = 1; j < 13380 * 3; j += 3) {
    low = Math.min(low, p[j])
    high = Math.max(high, p[j])
  }
  const ratio = (a.height * 0.01) / (high - low)
  for (let i = 0; i < p.length; i += 3) {
    p[i] *= ratio
    p[i + 1] = (p[i + 1] - low) * ratio + 0.012
    p[i + 2] *= ratio
  }
  return { p, ratio }
}
export function skeleton(p) {
  let names = Object.keys(body.meta.bones),
    j = {},
    b = {},
    base = {},
    align = {}
  for (const name of names) {
    const [parent, group] = body.meta.bones[name],
      bone = (b[name] = new T.Bone())
    bone.name = name
    const pt = (j[name] = V())
    for (const i of group) pt.add(temp.fromArray(p, i * 3))
    pt.multiplyScalar(1 / group.length)
  }
  for (const name of names) {
    const parent = body.meta.bones[name][0]
    const b0 = b[name]
    if (parent) b[parent].add(b0)
    base[name] = j[name].clone().sub(j[parent] || V())
    b0.position.copy(base[name])
    align[name] = Q()
  }
  // Rotate the fitted A-pose axes into motion-capture space. Keep the actual bind pose.
  for (const [i, side] of sides.entries()) {
    const sign = 1 - i * 2
    const dir = (n, m) =>
      j[side + m]
        .clone()
        .sub(j[side + n])
        .normalize()
    const palm = dir('HandPinky1', 'HandIndex1')
    for (const [from, to] of [
      ['Arm', 'ForeArm'],
      ['ForeArm', 'Hand'],
      ['Hand', 'HandMiddle1'],
    ]) {
      const f = dir(from, to).multiplyScalar(sign)
      const y = V()
        .crossVectors(from === 'Arm' ? V(0, 0, 1) : palm, f)
        .normalize()
      const z = V().crossVectors(f, y)
      align[side + from] = Q()
        .setFromRotationMatrix(new T.Matrix4().makeBasis(f, y, z))
        .invert()
    }
    for (const name of names.filter((n) => n.startsWith(side + 'Hand')))
      align[name] = align[side + 'Hand']
    for (const [from, to] of [
      ['UpLeg', 'Leg'],
      ['Leg', 'Foot'],
    ])
      align[side + from] = Q().setFromUnitVectors(dir(from, to), V(0, -1, 0))
  }
  const pre = {}
  for (let name of names) pre[name] = inv(align[body.meta.bones[name][0]] || Q())
  b.Hips.updateMatrixWorld(true)
  return { bones: b, base, align, pre, names, j, skel: new T.Skeleton(names.map((n) => b[n])) }
}
function setupGeometry(d, mask) {
  let g = new T.BufferGeometry()
  const ix = d.index
  if (mask) {
    const indices = []
    for (let i = 0; i < ix.length; i += 3)
      if (!(mask[d.ref[ix[i]]] && mask[d.ref[ix[i + 1]]] && mask[d.ref[ix[i + 2]]]))
        indices.push(ix[i], ix[i + 1], ix[i + 2])
    g.setIndex(indices)
  } else g.setIndex(attr(ix, 1))
  g.setAttribute(
    'uv',
    attr(
      Float32Array.from(d.uv, (x) => x / 8192),
      2,
    ),
  )
  return g
}
function makeGeometry(d, p, rig, slot, mask) {
  const g = setupGeometry(d, mask),
    n = d.ref.length,
    isBody = slot === 'Skin',
    pos = new Float32Array(n * 3),
    indices = new Uint16Array(n * 4),
    weights = new Float32Array(n * 4)
  const scales =
    !isBody &&
    d.meta.map(([a, b, v], k) => (v && a + b ? Math.abs(p[a * 3 + k] - p[b * 3 + k]) / v : 0.1))
  const len = isBody ? p.length / 3 : d.ids.length / 3
  const centers = new Float32Array(len * 3),
    skin = new Uint16Array(len * 4),
    ws = new Float32Array(len * 4)
  for (let i = 0; i < len; i++) {
    if (isBody) {
      centers.set(p.subarray(i * 3, i * 3 + 3), i * 3)
      skin.set(body.bi.subarray(i * 4, i * 4 + 4), i * 4)
      for (let k = 0; k < 4; k++) ws[i * 4 + k] = body.bw[i * 4 + k] / 65535
      continue
    }
    let a = d.a[2 * i] / 4096,
      b = d.a[2 * i + 1] / 4096
    const sums = {}
    for (let m = 0; m < 3; m++) {
      const id = d.ids[3 * i + m],
        w = m === 0 ? a : m === 1 ? b : 1 - a - b
      for (let k = 0; k < 3; k++) centers[i * 3 + k] += p[id * 3 + k] * w
      for (let k = 0; k < 4; k++) {
        const bi = body.bi[id * 4 + k]
        sums[bi] = (sums[bi] || 0) + w * body.bw[id * 4 + k]
      }
    }
    for (let k = 0; k < 3; k++) centers[i * 3 + k] += (d.off[i * 3 + k] / 4096) * scales[k]
    if (['Hair', 'Brows', 'Lashes', 'Eyes', 'Teeth', 'Glasses', 'Hat', 'Beard'].includes(slot)) {
      skin[i * 4] = rig.names.indexOf(
        slot === 'Eyes' ? (centers[i * 3] > 0 ? 'LeftEye' : 'RightEye') : 'Head',
      )
      ws[i * 4] = 1
    } else {
      const top = Object.keys(sums)
        .filter((k) => sums[k] > 0)
        .sort((a, b) => sums[b] - sums[a])
        .slice(0, 4)
      let sum = top.reduce((s, k) => s + sums[k], 0)
      top.forEach((k, j) => {
        skin[4 * i + j] = +k
        ws[4 * i + j] = sums[k] / sum
      })
    }
  }
  for (let i = 0; i < n; i++) {
    const id = d.ref[i]
    pos.set(centers.subarray(3 * id, 3 * id + 3), 3 * i)
    indices.set(skin.subarray(id * 4, id * 4 + 4), i * 4)
    weights.set(ws.subarray(id * 4, id * 4 + 4), i * 4)
  }
  for (let i = 0; i < weights.length; i++) if (!weights[i]) indices[i] = 0
  g.setAttribute('position', attr(pos, 3))
  g.setAttribute('skinIndex', attr(indices, 4))
  g.setAttribute('skinWeight', attr(weights, 4))
  return g
}
function normals(g, d) {
  g.computeVertexNormals()
  // Weld across UV seams without moving texture coordinates.
  const sums = new Float32Array(3 * 65536),
    norm = g.attributes.normal.array
  for (let i = 0; i < d.ref.length; i++)
    for (let k = 0; k < 3; k++) sums[d.ref[i] * 3 + k] += norm[i * 3 + k]
  for (let i = 0; i < d.ref.length; i++)
    temp
      .fromArray(sums, d.ref[i] * 3)
      .normalize()
      .toArray(norm, i * 3)
}
let expCache
function faceShapes(g, d, ratio, slot) {
  const skin = slot === 'Skin',
    n = d.ref.length
  if (!expCache)
    expCache = expressions.map((key) => {
      let v = new Float32Array(body.position.length)
      apply(v, key, 1)
      return v
    })
  g.morphTargetsRelative = true
  g.morphAttributes.position = []
  for (const [index, key] of expressions.entries()) {
    if (
      !skin &&
      !(
        (slot === 'Lashes' && key.startsWith('eye')) ||
        (slot === 'Brows' && key.startsWith('brow')) ||
        (slot === 'Beard' && key.match(/^(jaw|mouth)/)) ||
        (slot === 'Teeth' && key.startsWith('jaw'))
      )
    )
      continue
    const m = new Float32Array(3 * n),
      v = expCache[index]
    for (let i = 0; i < n; i++) {
      let id = d.ref[i]
      if (skin) for (let k = 0; k < 3; k++) m[i * 3 + k] = v[id * 3 + k] * ratio
      else {
        const a = d.a[2 * id] / 4096,
          b = d.a[2 * id + 1] / 4096,
          c = 1 - a - b
        for (let k = 0; k < 3; k++)
          m[i * 3 + k] =
            (v[3 * d.ids[id * 3] + k] * a +
              v[3 * d.ids[id * 3 + 1] + k] * b +
              v[3 * d.ids[id * 3 + 2] + k] * c) *
            ratio
      }
    }
    const att = attr(m, 3)
    att.name = key
    g.morphAttributes.position.push(att)
  }
}
export function canvas(w, h = w) {
  let c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function mapFrom(c) {
  let t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  t.userData.generated = true
  return t
}
let noise
function micro() {
  if (noise) return noise
  const c = canvas(512),
    ctx = c.getContext('2d'),
    d = ctx.createImageData(512, 512),
    rng = random(9832)
  for (let i = 0; i < d.data.length; i += 4) {
    let v = 150 + rng() * 80
    d.data.set([v, v, v, 255], i)
  }
  ctx.putImageData(d, 0, 0)
  noise = new T.CanvasTexture(c)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.repeat.set(7, 7)
  return noise
}
function paint(c, mark) {
  const ctx = c.getContext('2d'),
    [u, v, color, r, op] = mark
  ctx.globalAlpha = op
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(u * c.width, (1 - v) * c.height, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
}
export function skinMap(a, tex, g, rig) {
  const c = canvas(2048),
    ctx = c.getContext('2d')
  ctx.drawImage(tex.image, 0, 0, c.width, c.height)
  const pos = g.attributes.position,
    uv = g.attributes.uv,
    eye = rig.j.LeftEye,
    s = eye.x,
    rng = random(888)
  const grad = (u, v, r, color, alpha) => {
    let x = u * c.width,
      y = (1 - v) * c.height
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, color)
    gr.addColorStop(1, color + '00')
    ctx.globalAlpha = alpha
    ctx.fillStyle = gr
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
    ctx.globalAlpha = 1
  }
  for (let i = 0; i < pos.count; i++) {
    let x = Math.abs(pos.getX(i)) / s,
      y = (pos.getY(i) - eye.y) / s,
      z = (pos.getZ(i) - eye.z) / s
    if (z < -0.2 || y > 0.3 || y < -3.1) continue
    const u = uv.getX(i),
      v = uv.getY(i)
    if (a.freckles && y < -0.28 && y > -1.45 && x < 1.9 && rng() < a.freckles * 0.5)
      paint(c, [
        u + (rng() - 0.5) * 0.007,
        v + (rng() - 0.5) * 0.007,
        '#6c3318',
        0.4 + rng() * 1.7,
        0.12 + 0.38 * rng(),
      ])
    if (a.blush && Math.abs(x - 1.24) < 0.38 && Math.abs(y + 0.88) < 0.34)
      grad(u, v, 26, '#c84c3c', a.blush * 0.13)
    if (a.lipStrength && y < -1.6 && y > -2.19 && x < 0.78 && z > 0.3)
      grad(u, v, 6, a.lip, a.lipStrength * 0.1)
  }
  for (const m of a.marks) paint(c, m)
  return mapFrom(c)
}
export function dab(mesh, m) {
  paint(mesh.material.map.image, m)
  mesh.material.map.needsUpdate = true
}
function fabricMap(tex, a, slot, overlay) {
  if (!a.fabric.stripe && !overlay) return tex
  const c = canvas(1024),
    ctx = c.getContext('2d')
  if (tex) ctx.drawImage(tex.image, 0, 0, 1024, 1024)
  else {
    ctx.fillStyle = '#ddd'
    ctx.fillRect(0, 0, 1024, 1024)
  }
  if (a.fabric.stripe) {
    ctx.fillStyle = a.fabric.accent
    ctx.globalAlpha = 0.6
    for (let y = 0; y < 1024; y += a.fabric.stripe) ctx.fillRect(0, y, 1024, a.fabric.stripe * 0.32)
  }
  if (overlay) {
    ctx.globalAlpha = 0.91
    ctx.drawImage(overlay.image, 0, 0, 1024, 1024)
  }
  return mapFrom(c)
}
const fabrics = {
  Cotton: [0.8, 0.12],
  Denim: [0.85, 0.06],
  Silk: [0.35, 0.7],
  Leather: [0.39, 0.08],
  Wool: [0.92, 0.6],
  Polyester: [0.47, 0.3],
  Linen: [0.91, 0.15],
  Winter: [0.87, 0.5],
  Flowing: [0.43, 0.5],
}
export const clothSlots = ['Top', 'Bottom', 'Outfit', 'Shoes']
export function pattern(a) {
  // GarmentCode tee.TorsoFrontHalfPanel and TorsoBackHalfPanel, cm.
  const bust = a.chest || a.height * (0.53 + 0.06 * a.mass),
    back = bust * 0.46,
    total = bust * a.fabric.fit * 1.07,
    waist = a.height * 0.27
  return [bust - back, back].map((w) => {
    const width = ((0.5 * w) / bust) * total,
      hem = width * a.fabric.flare,
      grade = Math.tan((12 * pi) / 180)
    const height = waist * a.fabric.hem - grade * (width - total * 0.25) * 2
    return { width, hem, height, slope: grade * width }
  })
}
function reshape(g, a, r, slot) {
  let p = g.attributes.position.array,
    head = r.j.Head,
    eye = r.j.LeftEye,
    H = a.height / 100,
    gr = a.groom,
    f = a.fabric
  const motion = new Float32Array(p.length),
    colors = new Float32Array(p.length),
    tip = new T.Color(gr.tip),
    rnd = random(662)
  const [panel] = pattern(a)
  for (let i = 0; i < p.length; i += 3) {
    let x = p[i],
      y = p[i + 1],
      z = p[i + 2]
    if (slot === 'Hair') {
      let w = clamp((eye.y + 0.05 - y) / 0.15),
        v = clamp((eye.y + 0.06 - y) / 0.32),
        s = Math.sign(x),
        l = gr.length
      p[i] =
        x * gr.volume +
        Math.sin(65 * y + z * 8) * 0.016 * gr.curl +
        gr.comb * 0.021 * (1 - w) +
        s * w * 0.014 * gr.curl
      p[i + 1] = eye.y + (y - eye.y) * (y < eye.y ? l : 1 + (l - 1) * 0.45)
      p[i + 2] = eye.z + (z - eye.z) * gr.volume + Math.sin(y * 38 + x * 6) * gr.curl * 0.019
      motion[i] = 0.045 * v + 0.006 * w
      motion[i + 2] = 0.022 * v
      const c = new T.Color(1, 1, 1).lerp(tip, clamp(v * 0.72 + gr.frizz * rnd() * 0.18))
      c.multiplyScalar(1 + gr.grey * 3.5).toArray(colors, i)
    } else if (slot === 'Beard') {
      p[i] *= 1 + (gr.beardWidth || 0) * 0.12
      p[i + 1] -= clamp((head.y - y + 0.02) / 0.1) * (gr.beardLength || 0) * 0.042
    } else if (['Top', 'Bottom', 'Outfit'].includes(slot)) {
      const sleeve = clamp((Math.abs(x) - H * 0.103) / (H * 0.1)) * clamp((y / H - 0.5) * 9)
      const edge = slot === 'Bottom' ? clamp(1 - (y / H) * 2) : clamp((0.74 - y / H) * 5)
      let flare = mix(1, panel.hem / panel.width, edge),
        amount = clamp((0.84 - y / H) * 12)
      p[i] =
        x * (1 + (f.fit * flare - 1) * amount * (1 - sleeve)) +
        (x - Math.sign(x) * r.j.LeftArm.x) * sleeve * (f.sleeve - 1)
      p[i + 1] =
        y + (y - r.j.LeftArm.y) * (f.sleeve - 1) * sleeve - (f.hem - 1) * 0.2 * edge * (1 - sleeve)
      p[i + 2] = z * (1 + (f.fit - 1) * (1 - sleeve)) + (z - r.j.LeftArm.z) * sleeve * (f.sleeve - 1)
      // Clear the waistband with a small eased seam allowance. The
      // sleeve mask keeps the arms and cuffs in their fitted positions.
      if (slot === 'Top' && a.wear.Top === 'toigo_fisherman_sweater') {
        const w = clamp((0.645 - y / H) * 11) * (1 - sleeve)
        p[i] *= 1 + 0.115 * w
        const mid = r.j.Hips.z
        p[i + 2] = mid + (p[i + 2] - mid) * (1 + 0.185 * w)
      }
      motion[i] = 0.012 * edge * Math.cos(y * 17)
      motion[i + 2] = 0.013 * edge * Math.sin(x * 27 + y * 11)
    }
  }
  if (slot === 'Hair')
    g.setAttribute(
      'color',
      attr(
        colors.map((x) => clamp(x)),
        3,
      ),
    )
  if (['Hair', 'Top', 'Bottom', 'Outfit'].includes(slot)) {
    const m = attr(motion, 3)
    m.name = 'Sway'
    g.morphTargetsRelative = true
    g.morphAttributes.position = [m]
  }
}
// Short tapered ribbon fibers traced over the fitted hair mesh. Parallel transport
// carries a stable frame through the bend even near a vertical tangent.
function strands(mesh, a, rig, quality) {
  const g = mesh.geometry,
    src = g.attributes.position,
    normal = g.attributes.normal,
    G = a.groom
  const rng = random(8621),
    count = Math.floor((quality === 0 ? 280 : quality === 1 ? 950 : 2300) * G.density),
    points = 7
  if (count < 1) return null
  const pos = [],
    uv = [],
    idx = [],
    colors = [],
    si = [],
    sw = [],
    data = new Float32Array(points * 3),
    tan = [],
    frame = [],
    off = []
  const col = new T.Color(G.tip),
    b = rig.names.indexOf('Head')
  for (let i = 0; i < count; i++) {
    const k = Math.floor(rng() * src.count),
      x = src.getX(k),
      y = src.getY(k),
      z = src.getZ(k),
      dir = V().fromBufferAttribute(normal, k),
      len = 0.009 + 0.029 * rng()
    let f = V(G.comb * 0.44, -0.8, -0.42)
    f.addScaledVector(dir, -dir.dot(f)).normalize()
    let phase = rng() * pi * 2,
      shade = mix(0.2, 0.85, rng()),
      grey = rng() < G.grey
    for (let j = 0; j < points; j++) {
      let t = j / (points - 1),
        d = Math.sin(t * pi) * (0.002 + G.frizz * 0.006) + 0.0004
      data[j * 3] = x + t * f.x * len + d * dir.x + G.curl * 0.004 * Math.sin(t * 5 + phase)
      data[j * 3 + 1] = y + t * f.y * len + d * dir.y
      data[j * 3 + 2] = z + t * f.z * len + d * dir.z
    }
    let prev = dir.toArray()
    for (let j = 0; j < points; j++) {
      computeCurvePointTangent(data, 0, points, j, tan)
      stepNormalBishopFrame(...tan, ...prev, dir.x, dir.y, dir.z, frame)
      prev = frame.slice(3)
      const t = j / (points - 1),
        w = 0.00024 * (1 - t) * G.width,
        id = pos.length / 3
      for (let l of [-1, 1]) {
        for (let k = 0; k < 3; k++) pos.push(data[3 * j + k] + frame[k] * l * w)
        si.push(b, 0, 0, 0)
        sw.push(1, 0, 0, 0)
        uv.push(l > 0 ? 1 : 0, t)
        colors.push(...(grey ? [0.5, 0.48, 0.46] : [col.r * shade, col.g * shade, col.b * shade]))
        off.push(0.003 * t, 0, 0.002 * t)
      }
      if (j) idx.push(id - 2, id - 1, id, id, id - 1, id + 1)
    }
  }
  const out = new T.BufferGeometry()
  for (let [name, v, n] of [
    ['position', pos, 3],
    ['color', colors, 3],
    ['uv', uv, 2],
    ['skinWeight', sw, 4],
    ['skinIndex', si, 4],
  ])
    out.setAttribute(name, attr(name === 'skinIndex' ? new Uint16Array(v) : new Float32Array(v), n))
  out.setIndex(idx)
  out.computeVertexNormals()
  out.morphTargetsRelative = true
  const sway = attr(new Float32Array(off), 3)
  sway.name = 'Sway'
  out.morphAttributes.position = [sway]
  return new T.SkinnedMesh(
    out,
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.6 }),
  )
}
export function disposeActor(h) {
  if (!h) return
  h.root.removeFromParent()
  h.skel.dispose()
  h.root.traverse((o) => {
    if (o.geometry) o.geometry.dispose()
    if (o.material) {
      if (o.material.map?.userData.generated) o.material.map.dispose()
      o.material.dispose()
    }
  })
}
export async function buildActor(a, quality = 1) {
  let wear = { ...a.wear, Eyes: 'high-poly', Teeth: 'teeth_base' }
  if (wear.Outfit) {
    delete wear.Top
    delete wear.Bottom
  } else {
    wear.Top ||= 'toigo_fisherman_sweater'
    wear.Bottom ||= 'cortu_cargo_pants'
  }
  if (a.age < 16) {
    delete wear.Beard
    delete wear.Top
    delete wear.Bottom
    wear.Outfit = 'male_casualsuit06'
  }
  const entries = Object.entries(wear).filter(([slot, id]) => id && available(id + '.gz'))
  const maps = Object.fromEntries(
    entries.map(([slot, id]) => [slot, slot === 'Eyes' ? 'eye_' + a.eyes : id]),
  )
  maps.Skin = a.skin
  await preload(entries.map(([, id]) => id + '.gz'))
  const used = new Set([
    ...Object.values(maps),
    ...Object.values(a.decals),
    ...Object.values(maps).map((v) => v + '_normal'),
  ])
  const tx = {}
  await Promise.all(Array.from(used, async (key) => (tx[key] = await texture(key))))
  let { p, ratio } = shape(a),
    r = skeleton(p),
    mask = new Uint8Array(p.length / 3)
  const root = new T.Group()
  root.name = 'Character'
  root.add(r.bones.Hips)
  const meshes = {},
    anim = [],
    sway = []
  for (const [slot, id] of entries) for (let i of get(id).hide) mask[i] = 1
  if (wear.Top === 'toigo_fisherman_sweater') {
    for (let i = 0; i < 13380; i++) {
      let x = Math.abs(body.position[3 * i] / 30000),
        y = body.position[3 * i + 1] / 30000
      if (y < 0.535 && y > -0.08 && x < 0.306) mask[i] = 1
    }
  }
  function bind(slot, m) {
    m.name = slot
    m.frustumCulled = false
    m.castShadow = true
    m.receiveShadow = false
    m.normalizeSkinWeights()
    root.add(m)
    m.bind(r.skel, new T.Matrix4())
    meshes[slot] = m
    if (m.morphTargetDictionary?.Sway !== undefined) sway.push(m)
    else if (m.morphTargetInfluences?.length) anim.push(m)
  }
  for (const [slot, id] of [['Skin', 'body'], ...entries]) {
    const d = get(id),
      g = makeGeometry(d, p, r, slot, slot === 'Skin' ? mask : null)
    const tex = tx[maps[slot]],
      mat = { map: tex || null, color: a.colors[slot] || '#ffffff', side: T.DoubleSide, roughness: 0.62 }
    if (slot === 'Skin') {
      mat.map = skinMap(a, tex, g, r)
      mat.color = a.tone
      mat.roughness = a.rough
      mat.bumpMap = micro()
      mat.bumpScale = 0.00012 * a.detail
      mat.side = T.FrontSide
      mat.sheen = 0.06
      mat.sheenColor = new T.Color('#ff9277')
    } else if (slot === 'Eyes') {
      mat.alphaTest = 0.4
      mat.roughness = 0.24
      mat.clearcoat = 0.65
      mat.clearcoatRoughness = 0.09
      mat.side = T.FrontSide
    } else if (slot === 'Hair') {
      reshape(g, a, r, slot)
      mat.vertexColors = true
      mat.color = a.groom.tint
      mat.roughness = 0.78 - a.groom.shine * 0.52
      mat.alphaTest = 0.26
      mat.alphaToCoverage = true
      mat.sheen = 0.27
      mat.sheenColor = new T.Color('#caa78c')
    } else if (['Brows', 'Lashes', 'Beard'].includes(slot)) {
      mat.alphaTest = 0.03
      mat.transparent = true
      mat.depthWrite = false
      mat.opacity = slot === 'Lashes' ? 0.71 : 0.79
      mat.color = a.colors[slot] || '#9c8075'
      if (slot === 'Beard') reshape(g, a, r, slot)
    } else if (clothSlots.includes(slot)) {
      reshape(g, a, r, slot)
      const [rough, sheen] = fabrics[a.fabric.type]
      mat.map = fabricMap(tex, a, slot, tx[a.decals[slot]])
      mat.roughness = rough
      mat.sheen = sheen
      mat.sheenColor = new T.Color('#ddd3ce')
      if (tx[id + '_normal']) {
        mat.normalMap = tx[id + '_normal']
        mat.normalScale = new T.Vector2(0.6, 0.6)
      } else {
        mat.bumpMap = micro()
        mat.bumpScale = 0.00012
      }
    } else if (slot === 'Jewelry') {
      mat.metalness = 0.7
      mat.roughness = 0.22
      mat.color = a.colors[slot] || '#ffda8b'
    }
    if (['Skin', 'Brows', 'Lashes', 'Teeth', 'Beard'].includes(slot)) faceShapes(g, d, ratio, slot)
    normals(g, d)
    const m = new T.SkinnedMesh(g, new T.MeshPhysicalMaterial(mat))
    bind(slot, m)
    if (slot === 'Hair') {
      let fibers = strands(m, a, r, quality)
      if (fibers) bind('Fibers', fibers)
    }
  }
  root.updateMatrixWorld(true)
  trim(used)
  return {
    ...r,
    root,
    meshes,
    anim,
    sway,
    blink: eyeMotion(a.preset * 111 + 129),
    tilt: 0,
    velocity: 0,
    lastYaw: 0,
    body: p,
  }
}
