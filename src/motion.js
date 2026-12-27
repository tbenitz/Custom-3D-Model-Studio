import * as T from 'three'
import { get, preload } from './bank.js'
import { motion, hand, digits, sides, clamp, mix } from './catalog.js'
import { V, Q, quat, expressions } from './human.js'
const pi = Math.PI,
  rad = pi / 180,
  zero = [0, 0, 0]
export const expressionsList = {
  Smile: { mouthSmileLeft: 0.8, mouthSmileRight: 0.83, cheekSquintLeft: 0.35, cheekSquintRight: 0.35 },
  Surprise: {
    eyeWideLeft: 0.63,
    eyeWideRight: 0.63,
    browInnerUp: 1,
    browOuterUpLeft: 0.65,
    browOuterUpRight: 0.65,
    jawOpen: 0.54,
  },
  Frown: { mouthFrownLeft: 0.9, mouthFrownRight: 0.95, browInnerUp: 0.7 },
  Pensive: { mouthPucker: 0.3, eyeSquintLeft: 0.4, browDownRight: 0.54 },
  Skeptical: { browOuterUpLeft: 1, browDownRight: 0.8, mouthLeft: 0.49 },
  Laugh: {
    mouthSmileLeft: 1,
    mouthSmileRight: 1,
    cheekSquintRight: 0.72,
    cheekSquintLeft: 0.7,
    eyeBlinkLeft: 0.35,
    eyeBlinkRight: 0.35,
    jawOpen: 0.6,
  },
  Wink: { eyeBlinkLeft: 1, mouthSmileLeft: 0.73, browOuterUpRight: 0.55 },
  Angry: {
    browDownLeft: 1,
    browDownRight: 1,
    mouthPressLeft: 0.76,
    mouthPressRight: 0.76,
    noseSneerLeft: 0.45,
    noseSneerRight: 0.4,
  },
  Kiss: { mouthPucker: 1, eyeBlinkLeft: 0.6, eyeBlinkRight: 0.6 },
  Sleepy: { eyeBlinkLeft: 0.72, eyeBlinkRight: 0.72, jawOpen: 0.17 },
  Talk: {},
  'Look left': {},
  'Look right': {},
  Blink: {},
}
const base = [
  'Natural idle',
  'Walk',
  'Jog',
  'Run',
  'Wave',
  'Point',
  'Explain',
  'Nod',
  'Shake head',
  'Shrug',
  'Sit',
  'Read',
  'Text',
  'Drink',
  'Type',
  'Stretch',
  'Squat',
  'Dance',
  'Breathe',
  'Jump',
  'Listen',
  'Clap',
  'Greet',
  'Look around',
]
export const bank = [
  ...base.map((s) => ({
    id: s === 'Natural idle' ? 'idle' : s,
    label: s,
    group: 'Studio',
    duration: s === 'Walk' ? 2 : s === 'Wave' ? 3 : 4,
  })),
  ...Object.keys(expressionsList).map((s) => ({ id: 'e:' + s, label: s, group: 'Face', duration: 2 })),
  ...motion[1].map((a) => ({ ...a, id: 'mc' + a.id })),
  ...hand.map((a) => ({ ...a, id: 'hc' + a.id, group: 'Hands' })),
]
export const byID = Object.fromEntries(bank.map((c) => [c.id, c]))
export function findClip(a, id) {
  return byID[id] || a.custom.find((c) => c.id === id) || bank[0]
}
export function needs(id) {
  return id?.startsWith('mc') || id?.startsWith('hc') ? [id + '.gz'] : []
}
export async function prepare(a, plus = []) {
  let all = [a.clip, a.hand, ...a.blocks.map((b) => b.id), ...plus]
  await preload(all.flatMap(needs))
}
export const channels = [
  'Body',
  'Root',
  'Legs',
  'Feet',
  'Torso',
  'Left arm',
  'Right arm',
  'Left hand',
  'Right hand',
  'Fingers',
  'Neck',
  'Head',
  'Eyes',
  'Eyelids',
  'Brows',
  'Mouth',
  'Expression',
  'Breathing',
  'Props',
  'Camera',
  'Light',
  'Audio',
]
export function fits(k, l) {
  if (!l || l === 'Body') return true
  if (l === 'Root') return k === '$' || k === 'Hips'
  if (l === 'Legs') return /Leg|Foot|Toe|Hips/.test(k) || k === '$'
  if (l === 'Feet') return /Foot|Toe/.test(k)
  if (l === 'Torso') return /Spine|Shoulder/.test(k)
  if (l.endsWith(' arm')) return k.startsWith(l.split(' ')[0]) && /Arm|Shoulder|Hand/.test(k)
  if (l.endsWith(' hand')) return k.startsWith(l.split(' ')[0] + 'Hand')
  if (l === 'Fingers') return k.includes('Hand') && /\d/.test(k)
  if (l === 'Eyes') return /Eye|eyeLook/.test(k)
  if (l === 'Eyelids') return /eyeBlink|eyeWide|eyeSquint/.test(k)
  if (l === 'Mouth') return /mouth|jaw|tongue/.test(k)
  if (l === 'Brows') return k.includes('brow')
  if (l === 'Expression') return k.startsWith('@')
  if (l === 'Breathing') return k === 'Spine2'
  if (l === 'Props') return k.startsWith('!') || /Arm|Hand/.test(k)
  if (l === 'Camera') return k === 'Camera' || k === 'Target'
  if (l === 'Light') return k === 'Light'
  return l === k
}
export function defaultLane(id, side) {
  return id.startsWith('hc')
    ? side + ' hand'
    : id.startsWith('e:Look')
      ? 'Eyes'
      : id.startsWith('e:')
        ? 'Expression'
        : ['Wave', 'Greet', 'Point'].includes(id)
          ? 'Right arm'
          : ['Nod', 'Shake head', 'Look around'].includes(id)
            ? 'Head'
            : id === 'Breathe'
              ? 'Breathing'
              : 'Body'
}
export function ease(x, type, t1 = 0.1, t2 = 0.9) {
  switch (type) {
    case 'Step':
      return 0
    case 'Ease in':
      return x * x
    case 'Ease out':
      return x * (2 - x)
    case 'Smooth':
      return x * x * (3 - 2 * x)
    case 'Bezier':
      return 3 * (1 - x) ** 2 * x * t1 + 3 * (1 - x) * x * x * t2 + x * x * x
    default:
      return x
  }
}
export function keyAt(keys, t, def = 'Smooth') {
  if (!keys?.length) return null
  if (t <= keys[0].t) return keys[0].v
  if (t >= keys.at(-1).t) return keys.at(-1).v
  let l = 0,
    r = keys.length - 1
  while (r - l > 1) {
    let m = (l + r) >> 1
    if (keys[m].t > t) r = m
    else l = m
  }
  let a = keys[l],
    b = keys[r],
    f = ease((t - a.t) / (b.t - a.t), a.ease || def, a.out, b.in)
  return a.v.map((x, i) => mix(x, b.v[i], f))
}
export function setKey(track, t, v, def) {
  const item = track.find((k) => Math.abs(k.t - t) < 0.001)
  if (item) item.v = [...v]
  else track.push({ t: +t.toFixed(4), v: [...v], ease: def })
  track.sort((a, b) => a.t - b.t)
}
export function blendPose(p, layer, w = 1, mask = 'Body', add = false) {
  for (let [k, v] of Object.entries(layer)) {
    if (!fits(k, mask)) continue
    const old = p[k] || zero
    p[k] = v.map((b, i) => (add ? (old[i] || 0) + b * w : mix(old[i] || 0, b, w)))
  }
  return p
}
function fromRot(data, i, j, f) {
  function q(at) {
    let v = V().fromArray(data, at),
      s = v.length()
    return s > 0 ? Q().setFromAxisAngle(v.divideScalar(s), s / 9000) : Q()
  }
  return new T.Euler()
    .setFromQuaternion(q(i).slerp(q(j), f), 'YXZ')
    .toArray()
    .slice(0, 3)
}
function sampled(id, t, a, side, root) {
  const d = get(id),
    p = {}
  if (!d) return p
  if (id.startsWith('hc')) {
    const n = d.r.length / 90,
      x = clamp(t * 30, 0, n - 1),
      i = Math.floor(x),
      j = Math.min(n - 1, i + 1),
      base = side === 'Left' ? 0 : n * 45
    for (let k = 0; k < 15; k++)
      p[side + 'Hand' + digits[Math.floor(k / 3)] + ((k % 3) + 1)] = fromRot(
        d.r,
        base + i * 45 + k * 3,
        base + j * 45 + k * 3,
        x - i,
      )
  } else {
    const n = d.p.length / 3,
      x = clamp(t * 20, 0, n - 1),
      i = Math.floor(x),
      j = Math.min(n - 1, i + 1),
      width = motion[0].length * 3
    motion[0].forEach((name, k) => (p[name] = fromRot(d.r, i * width + k * 3, j * width + k * 3, x - i)))
    p.$ = [0, 1, 2].map((k) =>
      k === 1 || root ? (mix(d.p[i * 3 + k], d.p[j * 3 + k], x - i) * 0.001 * a.height) / 170 : 0,
    )
  }
  return p
}
function face(s, t) {
  let p = {}
  for (const [k, v] of Object.entries(expressionsList[s] || {})) p['@' + k] = [v]
  if (s === 'Talk') {
    p['@jawOpen'] = [0.09 + 0.34 * Math.abs(Math.sin(12 * t)) * (0.5 + 0.5 * Math.cos(3 * t))]
    p['@mouthFunnel'] = [0.22 + 0.19 * Math.sin(13 * t)]
    p['@mouthPucker'] = [0.16 + 0.16 * Math.cos(7.6 * t)]
  }
  if (s === 'Blink')
    p['@eyeBlinkLeft'] = p['@eyeBlinkRight'] = [Math.max(0, 1 - Math.abs(t - 0.28) * 6.7)]
  if (s.startsWith('Look')) p.LeftEye = p.RightEye = [0, s.endsWith('left') ? 0.34 : -0.34, 0]
  return p
}
function fingerPose(p, side, f) {
  let sign = side === 'Left' ? 1 : -1
  for (let [i, d] of digits.entries())
    for (let j = 1; j <= 3; j++) {
      const n = side + 'Hand' + d + j,
        amount = Array.isArray(f) ? f[i] : f
      p[n] =
        d === 'Thumb'
          ? [amount * 0.4, -sign * amount * 0.41, -sign * 0.35 * amount]
          : [0, 0, -sign * amount * (j === 2 ? 1.37 : 0.94)]
    }
}
function idle(t, a) {
  const p = {},
    s = Math.sin(t * 1.72),
    amp = a.traits.Relaxation + 0.5
  const age = Math.max(0, a.age - 48) * 0.0029
  p.Spine = [age + 0.01 * s, 0, Math.sin(t * 0.81) * 0.013 * amp]
  p.Spine2 = [-0.019 * s - 0.02, Math.sin(t * 0.62) * 0.032, 0]
  p.Head = [
    0.015 * Math.cos(t * 0.99) - age * 0.5,
    0.07 * Math.sin(t * 0.64) - 0.02,
    0.025 * Math.cos(0.48 * t),
  ]
  p.Neck = [-0.02, 0, 0]
  p.Hips = [0, 0.012 * Math.sin(t * 0.69), 0.007 * Math.sin(t)]
  p.$ = [0.008 * Math.sin(t * 0.82), 0, 0]
  for (const [i, side] of sides.entries()) {
    const sign = 1 - i * 2
    p[side + 'Arm'] = [0.03, -0.08 * sign, -sign * (1.37 + 0.017 * s)]
    p[side + 'Shoulder'] = [0.012 * s, 0, 0.008 * sign * s]
    p[side + 'ForeArm'] = [0, -sign * (0.18 + 0.018 * Math.sin(t + i)), 0]
    p[side + 'Hand'] = [0, 0.023 * sign, 0.022 * sign]
    p[side + 'UpLeg'] = [0, 0.073 * sign, sign * 0.075]
    p[side + 'Leg'] = [0.015, 0, 0]
    fingerPose(p, side, 0.17 + 0.02 * Math.sin(t * 1.13 + i))
  }
  return p
}
export function action(id, t, a, side = a.side, root = false) {
  if (id === 'idle') return idle(t, a)
  if (id.startsWith('mc') || id.startsWith('hc')) return sampled(id, t, a, side, root)
  if (id.startsWith('e:')) return face(id.slice(2), t)
  const clip = a.custom.find((c) => c.id === id)
  if (clip)
    return Object.fromEntries(
      Object.entries(clip.keys)
        .map(([k, ks]) => [k, keyAt(ks, t, 'Linear')])
        .filter(([, v]) => v),
    )
  const p = {},
    w = Math.sin(t * 3.8),
    b = Math.cos(2 * t),
    s = Math.sin(2 * t),
    freq = 2 * pi * t
  const gesture = (x, y, z, e, f, g) => {
    p.RightArm = [x, y, z]
    p.RightForeArm = [e, f, g]
  }
  switch (id) {
    case 'Walk':
    case 'Run':
    case 'Jog': {
      const jog = id !== 'Walk',
        run = id === 'Run',
        rate = run ? 1.75 : jog ? 1.43 : 1,
        phase = rate * freq
      for (let [i, side] of sides.entries()) {
        const angle = phase + i * pi,
          d = 1 - i * 2,
          step = Math.sin(angle),
          lift = Math.max(0, Math.cos(angle)),
          trail = Math.max(0, -step)
        p[side + 'UpLeg'] = [
          -(run ? 0.95 : jog ? 0.74 : 0.44) * step - (jog ? 0.25 : 0.12),
          0.03 * d,
          0.047 * d,
        ]
        p[side + 'Leg'] = [0.085 + lift * (jog ? 1.14 : 0.58) + trail * (jog ? 0.79 : 0.17), 0, 0]
        p[side + 'Foot'] = [-0.15 * step - 0.24 * lift, 0, 0]
        p[side + 'Arm'] = [step * (jog ? 0.66 : 0.38) + 0.09, -d * 0.05, -1.42 * d]
        p[side + 'ForeArm'] = [0, -d * (jog ? 1.1 : 0.29), 0]
      }
      p.Hips = [0, Math.sin(phase) * 0.13, 0.03 * Math.cos(phase)]
      p.Spine = [jog ? 0.19 : 0.035, -Math.sin(phase) * 0.24, 0]
      p.$ = [
        0.029 * Math.cos(phase),
        0.023 * Math.cos(phase * 2) + (jog ? 0.045 : 0),
        root ? t * (jog ? 2.5 : 1.1) : 0,
      ]
      break
    }
    case 'Wave':
    case 'Greet':
      gesture(0.02, 0.73, 0.2, 0.19, 0.17, -1.54 + 0.16 * w)
      p.RightHand = [0, 0.1, 0.31 * Math.cos(7 * t)]
      fingerPose(p, 'Right', 0.025)
      p.Head = [0, -0.17, 0.06]
      break
    case 'Point':
      gesture(0, 1.34, 0.1, 0.05, 0.19, 0.02)
      fingerPose(p, 'Right', [0, 0.92, 0.95, 0.96, 0.7])
      break
    case 'Explain':
    case 'Clap':
      for (let [i, side] of sides.entries()) {
        let d = 1 - 2 * i
        p[side + 'Arm'] = [-0.32, 0.05 * d, -1.29 * d]
        p[side + 'ForeArm'] = [
          id === 'Clap' ? 0 : 0.28,
          -d * (id === 'Clap' ? 1.76 : 1.08 + 0.29 * Math.sin(5 * t + i)),
          -d * (id === 'Clap' ? 0.7 + 0.3 * Math.cos(12 * t) : 0.13),
        ]
        p[side + 'Hand'] = [0.17 * d, 0.22 * d, 0.1 * s]
      }
      break
    case 'Nod':
      p.Head = [0.17 * Math.sin(5 * t), -0.05, 0]
      break
    case 'Shake head':
      p.Head = [-0.04, 0.4 * Math.sin(6 * t), 0.03]
      break
    case 'Look around':
      p.Head = [0.11 * s, 0.62 * Math.sin(t * 1.57), 0.03]
      break
    case 'Listen':
      p.Head = [0.02 * b, 0.1, 0.12]
      break
    case 'Shrug':
      p.LeftShoulder = [0, 0, 0.23 * (1 - b)]
      p.RightShoulder = [0, 0, -0.23 * (1 - b)]
      p.Head = [0.1 * b, 0.03, -0.08 * s]
      break
    case 'Sit':
      p.$ = [0, (-0.445 * a.height) / 170, 0]
      p.LeftUpLeg = [-1.5, 0.12, 0.06]
      p.RightUpLeg = [-1.52, -0.11, -0.04]
      p.LeftLeg = p.RightLeg = [1.49, 0, 0]
      p.Spine = [0.1 + 0.02 * s, 0, 0]
      p.LeftForeArm = [0, -1.3, 0]
      p.RightForeArm = [0, 1.28, 0]
      break
    case 'Read':
    case 'Type':
    case 'Text': {
      for (const [i, side] of sides.entries()) {
        let d = 1 - 2 * i
        p[side + 'Arm'] = [-0.26, 0.03 * d, -d * 1.4]
        p[side + 'ForeArm'] = [0, -d * (id === 'Type' ? 1.16 : id === 'Read' ? 1.76 : 1.99), -d * 0.55]
        p[side + 'Hand'] = [0, d * 0.17, 0.09 * w]
        fingerPose(p, side, id === 'Type' ? 0.25 + 0.13 * Math.sin(13 * t + i) : 0.42)
      }
      p.Head = [0.46, 0.06 * w, 0]
      break
    }
    case 'Drink':
      gesture(-0.47, 0.14, 1.2, 0.24, 2.29, 0.37)
      p.Head = [-0.12 + 0.15 * b, 0, 0]
      fingerPose(p, 'Right', 0.64)
      break
    case 'Stretch':
      p.RightArm = [0, 0.3, -1.32 + 0.13 * b]
      p.LeftArm = [0, -0.3, 1.35 + 0.08 * b]
      p.Spine = [-0.1, 0, 0.13 * s]
      break
    case 'Squat': {
      let u = (1 - b) * 0.5
      p.LeftUpLeg = p.RightUpLeg = [-1.26 * u, 0, 0]
      p.LeftLeg = p.RightLeg = [1.85 * u, 0, 0]
      p.LeftFoot = p.RightFoot = [-0.59 * u, 0, 0]
      p.Spine = [0.45 * u, 0, 0]
      p.$ = [0, -0.36 * u, 0]
      break
    }
    case 'Jump': {
      let u = Math.max(0, Math.sin(3.14 * t))
      p.$ = [0, 0.34 * u, 0]
      p.LeftArm = [0, 0, -1.34 + 2.28 * u]
      p.RightArm = [0, 0, 1.34 - 2.28 * u]
      break
    }
    case 'Breathe':
      p.Spine2 = [-0.053 * Math.sin(1.57 * t), 0, 0]
      break
    case 'Dance':
      p.$ = [0.1 * s, 0.047 * Math.abs(w), 0]
      p.Hips = [0.07 * w, 0.22 * b, 0.16 * s]
      p.Spine = [0.07 * s, -0.25 * b, -0.2 * s]
      p.LeftArm = [0.31, 0.13, 0.56 * w - 0.45]
      p.RightArm = [0, 0.44, 0.89 * s + 0.16]
      p.LeftForeArm = [0, -1.2, 0.22]
      p.RightForeArm = [0, 1, -0.43]
      break
  }
  return p
}
export function evaluate(a, t, mode, project, extra) {
  const p = idle(t, a)
  for (const k of Object.keys(a.face)) p['@' + k] = [a.face[k]]
  if (a.expression) blendPose(p, face(a.expr, t), a.expression)
  if (mode === 'auto' && extra?.pose) blendPose(p, extra.pose)
  else if (mode === 'sequence') {
    const solo = Object.values(a.mix).some((m) => m.solo)
    for (const b of a.blocks
      .filter((b) => t >= b.t && t < b.t + b.len)
      .sort((x, y) => (a.mix[x.lane]?.priority || 0) - (a.mix[y.lane]?.priority || 0))) {
      const m = a.mix[b.lane] || {}
      if (m.mute || (solo && !m.solo)) continue
      let len = findClip(a, b.id).duration,
        dt = t - b.t,
        u = dt * (b.speed || 1) * (m.speed || 1) + (b.offset || 0)
      if (b.loop) u %= len
      else u = Math.min(len, u)
      const f = b.fade ? clamp(Math.min(dt, b.len - dt) / b.fade) : 1
      const w = f * (m.weight ?? 1) * (b.weight ?? 1) * (keyAt(m.keys, t)?.[0] ?? 1)
      blendPose(
        p,
        action(
          b.id,
          b.reverse ? len - u : u,
          a,
          b.lane.startsWith('Left') ? 'Left' : b.lane.startsWith('Right') ? 'Right' : a.side,
          project.root,
        ),
        w,
        b.lane,
        b.add,
      )
    }
  } else {
    if (a.clip !== 'idle')
      blendPose(p, action(a.clip, t % findClip(a, a.clip).duration, a, a.side, project.root))
    if (a.hand) blendPose(p, action(a.hand, t % findClip(a, a.hand).duration, a), a.grip)
  }
  if (extra?.live) blendPose(p, extra.live)
  if (project.audio && !a.mix.Audio?.mute && t < project.audio.duration) {
    const aud = project.audio,
      idx = Math.min(Math.floor(t * 30), aud.rms.length - 1),
      w = aud.rms[idx] * aud.gain
    p['@jawOpen'] = [clamp(w * 0.68)]
    p['@mouthFunnel'] = [w * aud.tone[idx] * 0.54]
    p['@mouthStretchLeft'] = p['@mouthStretchRight'] = [w * (1 - aud.tone[idx]) * 0.35]
  }
  if (mode !== 'auto') {
    for (const [k, keys] of Object.entries(a.keys)) {
      let v = keyAt(keys, t, project.easing)
      if (v) p[k] = v
    }
    Object.assign(p, a.pose)
  }
  return p
}
export function applyPose(h, a, p, t, dt, project, freeze = false) {
  const eyes = freeze
    ? { x: 0, y: 0, blink: 0 }
    : { ...h.blink(dt * a.blink, a.gaze === 'Camera' ? h.look : null) }
  if (a.gaze === 'Manual') {
    eyes.x = a.lookX
    eyes.y = a.lookY
  }
  if (a.gaze === 'Camera' && h.look) Object.assign(eyes, h.look)
  const head = p.Head || zero,
    yaw = head[1]
  for (const n of h.names) {
    let [x, y, z] = p[n] || zero
    if (n.endsWith('Eye')) {
      const eye = n.slice(0, -3),
        sg = eye === 'Left' ? 1 : -1
      x +=
        eyes.y * 0.63 + 0.36 * ((p['@eyeLookDown' + eye]?.[0] || 0) - (p['@eyeLookUp' + eye]?.[0] || 0))
      y +=
        eyes.x * 0.72 +
        sg * 0.43 * ((p['@eyeLookOut' + eye]?.[0] || 0) - (p['@eyeLookIn' + eye]?.[0] || 0))
    }
    const bone = h.bones[n]
    if (![x, y, z].every(Number.isFinite)) x = y = z = 0
    if (n === 'Head') {
      x = clamp(x, -1.24, 1.24)
      y = clamp(y, -1.68, 1.68)
    }
    if (n === 'Jaw') x += 0.28 * (p['@jawOpen']?.[0] || 0)
    bone.quaternion
      .copy(h.pre[n])
      .multiply(quat(x, y, z))
      .multiply(h.align[n])
  }
  h.bones.Hips.position.copy(h.base.Hips).add(V().fromArray(p.$ || zero))
  if (!p.absolute) {
    h.root.updateMatrixWorld(true)
    const feet = Math.min(
      ...['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'].map(
        (n) =>
          h.bones[n].getWorldPosition(V()).y - ((n.endsWith('Foot') ? 0.076 : 0.035) * a.height) / 172,
      ),
    )
    const adj = clamp(-feet, -0.085, 0.18)
    if ((p.$?.[1] || 0) < 0.05 || feet < 0) h.bones.Hips.position.y += adj
  }
  for (const mesh of h.anim)
    for (const [k, i] of Object.entries(mesh.morphTargetDictionary)) {
      mesh.morphTargetInfluences[i] = clamp(
        Math.max(p['@' + k]?.[0] || 0, k.startsWith('eyeBlink') ? eyes.blink : 0),
      )
    }
  if (dt > 0) {
    const step = Math.min(0.035, dt)
    h.velocity += clamp(h.lastYaw - yaw, -0.29, 0.29) * 9 + (-h.tilt * 49 - 11 * h.velocity) * step
    h.tilt += step * h.velocity
    h.lastYaw = yaw
  }
  for (const m of h.sway) {
    const wind = (a.groom.wind + project.wind) * Math.sin(3.1 * t)
    m.morphTargetInfluences[0] = clamp(
      m.name === 'Hair' || m.name === 'Fibers'
        ? h.tilt + wind + 0.4 * p.Hips[2]
        : a.fabric.physics * (wind + Math.sin(4.1 * t) * 0.16 + p.LeftUpLeg[0] * 0.27),
      -0.85,
      0.85,
    )
  }
  h.root.updateMatrixWorld(true)
}
export function capturePose(h) {
  const p = {}
  for (const n of h.names) {
    let q = h.pre[n]
      .clone()
      .invert()
      .multiply(h.bones[n].quaternion)
      .multiply(h.align[n].clone().invert())
    if (n === 'Hips') q.premultiply(h.root.quaternion)
    p[n] = new T.Euler().setFromQuaternion(q, 'YXZ').toArray().slice(0, 3)
  }
  p.$ = h.bones.Hips.getWorldPosition(V()).sub(h.base.Hips).toArray()
  const skin = h.meshes.Skin
  for (let [k, i] of Object.entries(skin.morphTargetDictionary))
    p['@' + k] = [skin.morphTargetInfluences[i]]
  if (p.Jaw) p.Jaw[0] -= 0.28 * (p['@jawOpen']?.[0] || 0)
  return p
}
export function recordSample(keys, p, t) {
  for (let [name, value] of Object.entries(p)) {
    if (!Array.isArray(value)) continue
    const ks = (keys[name] ??= []),
      v = value.map((n) => Math.round(n * 10000) / 10000)
    if (ks.length > 1 && v.every((x, i) => x === ks.at(-1).v[i] && x === ks.at(-2).v[i])) ks.pop()
    ks.push({ t: Math.round(t * 1000) / 1000, v, ease: 'Linear' })
  }
}
