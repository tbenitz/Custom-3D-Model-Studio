import { urlFor } from './resources.js'
import { FaceLandmarker, PoseLandmarker, HandLandmarker } from '@mediapipe/tasks-vision'
import { V, canvas } from './human.js'
import { clamp, mix } from './catalog.js'
import { modelData } from './bank.js'
import { recordSample } from './motion.js'
let current, kind, wasm, task
export function releaseVision() {
  current?.close()
  current = null
  kind = ''
  if (wasm) URL.revokeObjectURL(wasm)
  wasm = null
}
async function detector(k, note) {
  if (kind === k && current) return current
  if (task) await task
  const start = async () => {
    if (current) current.close()
    current = null
    kind = ''
    note('Loading ' + k + ' landmarks on this device…')
    if (!wasm)
      wasm = URL.createObjectURL(new Blob([await modelData('wasm')], { type: 'application/wasm' }))
    const factory = { face: FaceLandmarker, hand: HandLandmarker, pose: PoseLandmarker }[k]
    const baseOptions = { modelAssetBuffer: await modelData(k), delegate: 'CPU' }
    const extras =
      k === 'face'
        ? {
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            minFaceDetectionConfidence: 0.42,
          }
        : k === 'pose'
          ? { numPoses: 1, outputSegmentationMasks: false, minPoseDetectionConfidence: 0.48 }
          : { numHands: 2 }
    current = await factory.createFromOptions(
      { wasmLoaderPath: urlFor('assets/vision.js'), wasmBinaryPath: wasm },
      { baseOptions, runningMode: 'IMAGE', ...extras },
    )
    kind = k
    return current
  }
  try {
    task = start()
    return await task
  } finally {
    task = null
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export function snapshot(source, limit = 1280) {
  let w = source.videoWidth || source.width,
    h = source.videoHeight || source.height,
    s = Math.min(1, limit / Math.max(w, h))
  if (!w || !h) throw Error('No video frame available')
  const c = canvas(Math.round(w * s), Math.round(h * s))
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height)
  return c
}
const median = (l) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)]
const colorHex = (c) =>
  '#' + c.map((x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('')
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
function faceEstimate(c, result) {
  const pts = result.faceLandmarks[0].map((p) => ({
    x: p.x * c.width,
    y: p.y * c.height,
    z: p.z * c.width,
  }))
  const l = pts[468],
    r = pts[473],
    span = dist(l, r),
    mid = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 }
  if (span < 12) return
  const angle = Math.atan2(r.y - l.y, r.x - l.x)
  const rel = (i) => ((pts[i].y - mid.y) * Math.cos(angle) - (pts[i].x - mid.x) * Math.sin(angle)) / span
  const width = (i, j) => dist(pts[i], pts[j]) / span
  const yaw = clamp((pts[1].x - mid.x) / span, -1, 1)
  const norm = canvas(288, 352),
    ctx = norm.getContext('2d', { willReadFrequently: true })
  ctx.translate(144, 140)
  ctx.scale(112 / span, 112 / span)
  ctx.rotate(-angle)
  ctx.drawImage(c, -mid.x, -mid.y)
  const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  // Charbaby skin_mask.py seeds. Estimate medians inside cheek and bridge samples,
  // compare with the visible crown, and discard highlights and background edges.
  function sample(points) {
    let rgb = [[], [], []]
    for (const { x, y } of points)
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const u = Math.round(x + i),
            v = Math.round(y + j)
          if (u < 0 || u >= c.width || v < 0 || v >= c.height) continue
          const k = (v * c.width + u) * 4
          if (pixels[k + 3] < 128) continue
          for (let b = 0; b < 3; b++) rgb[b].push(pixels[k + b])
        }
    return rgb[0].length ? rgb.map(median) : null
  }
  const skin = sample(
    [6, 197, 195, 5, 4, 1, 50, 101, 118, 117, 280, 330, 347, 346, 9, 151, 108, 337].map((i) => pts[i]),
  )
  if (!skin) return
  const crown = sample(
    [-0.42, -0.27, -0.12, 0.1, 0.3, 0.42].map((u) => ({
      x: pts[10].x + u * span,
      y: pts[10].y - 0.14 * span,
    })),
  )
  const eye = sample([469, 470, 471, 472, 474, 475, 476, 477].map((i) => pts[i])) || skin
  const nose = (pts[168].z - pts[1].z) / span
  const morph = {},
    s = (name, val, scale) => (morph[name] = clamp(val * scale, -0.78, 0.78))
  s('nose-scale-horiz', width(98, 327) - 0.56, 3)
  s('nose-scale-vert', rel(2) - 0.56, 2.9)
  s('nose-scale-depth', nose - 0.25, 3)
  s('nose-nostrils-width', width(49, 279) - 0.48, 2.6)
  s('nose-point-width', width(45, 275) - 0.39, 1.5)
  s('head-scale-horiz', width(234, 454) - 2.19, 1.17)
  s('head-scale-vert', width(10, 152) - 2.84, 0.88)
  s('mouth-scale-horiz', width(61, 291) - 0.78, 3)
  s('mouth-trans-vertical', 0.94 - rel(13), 3)
  s('mouth-upperlip-height', width(0, 13) - 0.104, 5)
  s('mouth-lowerlip-height', width(14, 17) - 0.146, 5)
  s('chin-width', width(148, 377) - 0.72, 1.9)
  s('chin-height', rel(152) - 1.72, 1.74)
  s('chin-bones', width(172, 397) - 1.72, 1.5)
  s('forehead-scale-vert', -rel(10) - 1.07, 1.4)
  for (const [prefix, left, right, up, low] of [
    ['r', 33, 133, 159, 145],
    ['l', 362, 263, 386, 374],
  ]) {
    s(prefix + '-eye-scale', width(left, right) - 0.45, 3.1)
    s(prefix + '-eye-height2', width(up, low) - 0.16, 4.5)
    s(prefix + '-eye-trans-spacing', width(133, 362) - 0.55, 1.3)
    s(prefix + '-cheek-volume', width(93, 323) - 2.14, 1.2)
  }
  s('eyebrows-trans-vertical', -rel(105) - 0.34, 2.9)
  const hair = crown && Math.hypot(...skin.map((v, i) => v - crown[i])) > 34 ? crown : null
  return { morph, skin, hair, eye, yaw, span, patch: norm.toDataURL('image/webp', 0.93) }
}
function bodyEstimate(c, result) {
  const pts = result.landmarks[0]
  if (!pts) return null
  const pos = pts.map((p) => ({ x: p.x * c.width, y: p.y * c.height }))
  const width = (a, b) => dist(pos[a], pos[b])
  if ([11, 12, 23, 24].some((i) => pts[i].visibility < 0.6)) return null
  let trunk = (width(11, 23) + width(12, 24)) * 0.5
  if (trunk < 20) return null
  let m = {
    'measure-shoulder-dist': clamp((width(11, 12) / trunk - 0.78) * 2, -0.55, 0.55),
    'measure-hips-circ': clamp((width(23, 24) / trunk - 0.54) * 2.2, -0.55, 0.55),
  }
  if ([25, 26, 27, 28].every((i) => pts[i].visibility > 0.65)) {
    m['measure-upperleg-height'] = clamp(
      ((width(23, 25) + width(24, 26)) / (2 * trunk) - 0.91) * 2,
      -0.6,
      0.6,
    )
    m['measure-lowerleg-height'] = clamp(
      ((width(25, 27) + width(26, 28)) / (2 * trunk) - 0.88) * 2,
      -0.6,
      0.6,
    )
  }
  if (pts[15].visibility > 0.6)
    m['measure-lowerarm-length'] = clamp((width(13, 15) / trunk - 0.56) * 2, -0.6, 0.6)
  const mask = result.segmentationMasks?.[0]
  if (mask) {
    let arr = mask.getAsFloat32Array(),
      y = Math.floor((pts[11].y * 0.4 + pts[23].y * 0.6) * mask.height),
      u = Math.floor((pts[23].x + pts[24].x) * 0.5 * mask.width),
      n = 0
    for (let d of [-1, 1])
      for (let x = u; x >= 0 && x < mask.width && arr[y * mask.width + x] > 0.65; x += d) n++
    if (n) m['measure-waist-circ'] = clamp(((n * c.width) / mask.width / trunk - 0.61) * 1.4, -0.55, 0.55)
  }
  return m
}
export async function fitPhotos(input, a, note, strength = 0.78) {
  const photos = []
  for (let [i, f] of Array.from(input).slice(0, 10).entries()) {
    note('Decoding reference ' + (i + 1))
    let bm =
      f instanceof HTMLCanvasElement ? f : await createImageBitmap(f, { imageOrientation: 'from-image' })
    const c = snapshot(bm)
    bm.close?.()
    photos.push({ c, src: snapshot(c, 780).toDataURL('image/webp', 0.9) })
  }
  for (const stage of ['face', 'pose']) {
    let model = await detector(stage, note)
    for (let [i, item] of photos.entries()) {
      note(
        (stage === 'pose' ? 'Checking visible body joints' : 'Mapping facial landmarks') +
          ' · ' +
          (i + 1) +
          ' / ' +
          photos.length,
      )
      await sleep(18)
      const result = model.detect(item.c)
      if (stage === 'face' && result.faceLandmarks?.length) item.fit = faceEstimate(item.c, result)
      if (stage === 'pose') item.body = bodyEstimate(item.c, result)
      result.segmentationMasks?.forEach((m) => m.close())
    }
  }
  releaseVision()
  const fitted = photos.filter((p) => p.fit || p.body)
  if (!fitted.length)
    throw Error('No clear face or body detected. Try a brighter, front-facing portrait.')
  note('Blending measurements and refitting the skeleton…')
  await sleep(24)
  const old = a.photos.length
  for (const item of photos) {
    delete item.c
    a.photos.push(item)
  }
  const faces = a.photos.filter((p) => p.fit).map((p) => p.fit),
    bodies = a.photos.filter((p) => p.body).map((p) => p.body)
  function average(k, list, fn) {
    let sum = 0,
      w = 0
    for (let m of list) {
      let r = fn(m, k)
      if (Number.isFinite(r)) {
        let f = clamp(1 - Math.abs(m.yaw || 0) * 1.7, 0.12, 1)
        sum += r * f
        w += f
      }
    }
    return w ? sum / w : 0
  }
  for (const [list, fn] of [
    [faces, (m, k) => m.morph[k]],
    [bodies, (m, k) => m[k]],
  ]) {
    for (const k of new Set(list.flatMap((x) => Object.keys(x.morph || x)))) {
      const v = average(k, list, fn)
      if (a.photoBase?.[k] != null && Math.abs((a.morph[k] || 0) - a.photoBase[k]) > 0.01) continue
      a.morph[k] = mix(a.morph[k] || 0, v, strength)
      ;(a.photoBase ??= {})[k] = a.morph[k]
    }
  }
  if (faces.length) {
    const rgb = [0, 1, 2].map((k) => average(k, faces, (m, k) => m.skin[k])),
      mean = rgb.reduce((a, b) => a + b) / 3
    if (!old) {
      const sex = a.sex > 0.5 ? 'male' : 'female'
      a.skin = mean < 110 ? 'young_african_' + sex : 'young_caucasian_' + sex + '2'
      const scale = mean < 110 ? [104, 71, 58] : [220, 176, 154]
      a.tone = colorHex(rgb.map((v, i) => clamp((v / scale[i]) * 243, 138, 255)))
      const hair = faces.find((p) => p.hair)?.hair
      if (hair) {
        a.groom.tint = colorHex(hair.map((v) => v * 1.5 + 43))
        a.groom.tip = colorHex(hair)
        a.wear.Hair = a.sex > 0.5 ? 'short04' : 'ponytail01'
      }
      const [r, g, b] = faces[0].eye
      a.eyes = b > r * 1.04 ? 'blue' : g > r * 1.02 ? 'green' : 'brown'
    }
  }
  a.projection = strength * 0.62
  return { faces: faces.length, bodies: bodies.length, missing: photos.length - fitted.length }
}
// Soft projection of observed color residuals onto fitted 3D vertices. The skin
// texture and underlying UV coordinates remain editable, including after a fit.
export async function projectSkin(a, h) {
  if (!a.projection || !a.photos.length) return
  const views = a.photos.filter((v) => v.fit?.patch).map((v) => v.fit)
  if (!views.length) return
  const g = h.meshes.Skin.geometry,
    p = g.attributes.position,
    col = new Float32Array(p.count * 3).fill(1),
    W = new Float32Array(p.count)
  const eye = h.j.LeftEye,
    scale = eye.x
  for (let v of views) {
    const img = new Image()
    img.src = v.patch
    await img.decode()
    const c = canvas(288, 352),
      ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const data = ctx.getImageData(0, 0, 288, 352).data
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / scale,
        y = (p.getY(i) - eye.y) / scale,
        z = (p.getZ(i) - eye.z) / scale
      let weight =
        clamp((2.04 - Math.abs(x)) * 1.75) *
        clamp((1.87 - y) * 2) *
        clamp((y + 3.18) * 1.8) *
        clamp((z + 0.34) * 2.2)
      weight *= clamp(1 - Math.abs(v.yaw) * 1.5 + x * v.yaw, 0.08, 1)
      if (Math.abs(Math.abs(x) - 1) < 0.55 && Math.abs(y) < 0.28) weight *= 0.16
      if (weight < 0.01) continue
      const u = Math.round(144 + (x + z * v.yaw * 1.3) * 56),
        b = Math.round(140 - y * 56)
      if (u < 0 || u >= 288 || b < 0 || b >= 352) continue
      const k = (b * 288 + u) * 4
      for (let m = 0; m < 3; m++)
        col[i * 3 + m] += (clamp(data[k + m] / Math.max(32, v.skin[m]), 0.34, 1.6) - 1) * weight
      W[i] += weight
    }
  }
  for (let i = 0; i < col.length; i++)
    col[i] = clamp(1 + ((col[i] - 1) / Math.max(1, W[Math.floor(i / 3)])) * a.projection)
  g.setAttribute('color', new g.attributes.position.constructor(col, 3))
  h.meshes.Skin.material.vertexColors = true
  h.meshes.Skin.material.needsUpdate = true
}
function captured(kind, r) {
  const out = {}
  if (kind === 'face' && r.faceLandmarks.length) {
    for (let ch of r.faceBlendshapes[0].categories)
      if (!ch.categoryName.startsWith('_')) out['@' + ch.categoryName] = [ch.score]
    const m = r.facialTransformationMatrixes[0]?.data
    if (m) out.Head = [Math.asin(clamp(-m[9], -1, 1)), Math.atan2(m[8], m[10]), Math.atan2(m[1], m[5])]
  }
  if (kind === 'pose' && r.worldLandmarks[0]) {
    const points = r.worldLandmarks[0]
    for (let i = 0; i < 2; i++) {
      let s = i ? 'Left' : 'Right',
        sign = i ? 1 : -1
      const ang = (j, k) => {
        const a = points[j + i],
          b = points[k + i]
        return [
          Math.atan2(b.z - a.z, Math.hypot(b.y - a.y, b.x - a.x)),
          Math.atan2(a.y - b.y, (b.x - a.x) * sign),
        ]
      }
      const ok = (...idx) => idx.every((k) => points[k + i].visibility > 0.52)
      if (ok(11, 13)) {
        const q = ang(11, 13)
        out[s + 'Arm'] = [0, sign * q[0], sign * q[1]]
        if (ok(15)) {
          let m = ang(13, 15)
          out[s + 'ForeArm'] = [0, sign * (m[0] - q[0]), sign * clamp(m[1] - q[1], -1.9, 1.9)]
        }
      }
      if (ok(23, 25)) {
        const q = ang(23, 25)
        out[s + 'UpLeg'] = [q[0], 0, sign * (q[1] + Math.PI / 2)]
        if (ok(27)) out[s + 'Leg'] = [clamp(ang(25, 27)[0] - q[0], 0, 2.35), 0, 0]
      }
    }
    if (points[11].visibility > 0.52 && points[12].visibility > 0.52)
      out.Spine2 = [
        0,
        clamp((points[11].z - points[12].z) * 2, -1.25, 1.25),
        clamp((points[11].y - points[12].y) * 1.8, -0.65, 0.65),
      ]
  }
  if (kind === 'hand')
    for (let [i, lm] of r.worldLandmarks.entries()) {
      let side = r.handedness[i][0].categoryName === 'Left' ? 'Right' : 'Left',
        sign = side === 'Left' ? 1 : -1
      let vector = (i, j) => V(lm[j].x - lm[i].x, lm[j].y - lm[i].y, lm[j].z - lm[i].z)
      for (let [f, name] of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].entries())
        for (let j = 1; j <= 3; j++) {
          let k = f * 4 + j,
            bend = vector(j === 1 ? 0 : k - 1, k).angleTo(vector(k, k + 1))
          out[side + 'Hand' + name + j] =
            f === 0 ? [bend * 0.42, -sign * bend * 0.6, 0] : [0, 0, -sign * clamp(bend, 0, 1.7)]
        }
    }
  return out
}
export async function trackVideo(video, overlay, k, note, receive, configuration) {
  const model = await detector(k, note)
  note('Waiting for visible landmarks…')
  let running = true,
    timer = 0,
    prev = {},
    last = -1
  const step = () => {
    if (!running) return
    if (!video.paused && video.readyState >= 2 && video.currentTime !== last) {
      last = video.currentTime
      try {
        const result = model.detect(video),
          next = captured(k, result),
          ctx = overlay.getContext('2d')
        ctx.clearRect(0, 0, overlay.width, overlay.height)
        ctx.fillStyle = '#bdffda'
        for (let lm of result.faceLandmarks || result.landmarks || [])
          for (let p of lm)
            if (p.visibility == null || p.visibility > 0.42)
              ctx.fillRect(p.x * overlay.width, p.y * overlay.height, 2.5, 2.5)
        result.segmentationMasks?.forEach((m) => m.close())
        if (Object.keys(next).length) {
          for (let [n, v] of Object.entries(next))
            next[n] = v.map((x, i) =>
              mix(prev[n]?.[i] ?? x, x * configuration.gain, 1 - configuration.smooth),
            )
          prev = next
          receive(next, last)
        } else note('No visible ' + k + ' landmarks')
      } catch (e) {
        running = false
        note(e.message)
        return
      }
    }
    timer = setTimeout(step, 55)
  }
  step()
  return () => {
    running = false
    clearTimeout(timer)
  }
}
