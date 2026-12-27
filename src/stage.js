import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { V } from './human.js'
import { action, blendPose } from './motion.js'
import { clamp, mix, profiles } from './catalog.js'
const sets = [
  [],
  ['Marker', 'Marker'],
  ['Couch', 'Bookshelf', 'Plant', 'Lamp', 'Television', 'Rug', 'Book', 'Phone', 'Mug'],
  ['Bed', 'Dresser', 'Lamp', 'Plant', 'Rug', 'Phone', 'Book'],
  ['Counter', 'Fridge', 'Stool', 'Island', 'Kettle', 'Mug', 'Bowl', 'Bottle'],
  ['Desk', 'Chair', 'Monitor', 'Keyboard', 'Laptop', 'Plant', 'Bookshelf', 'Mug', 'Phone'],
  ['Table', 'Chair', 'Chair', 'Screen', 'Lamp', 'Plant', 'Laptop', 'Glass'],
  ['Table', 'Chair', 'Bench', 'Lamp', 'Plant', 'Bowl', 'Glass', 'Bottle'],
  ['Counter', 'Stool', 'Chair', 'Table', 'Plant', 'Lamp', 'Mug', 'Book', 'Phone'],
  ['Bench', 'Locker', 'Mirror', 'Weights', 'Dumbbell', 'Bottle', 'Mat'],
  ['Mirror', 'Barre', 'Speaker', 'Mat', 'Bench', 'Bottle'],
  ['Speaker', 'Speaker', 'Screen', 'Amplifier', 'Microphone', 'Guitar', 'Keyboard'],
  ['Tree', 'Tree', 'Bench', 'Shrub', 'Path', 'Lamp', 'Book', 'Bottle'],
  ['Building', 'Building', 'Sign', 'Bench', 'Tree', 'Path', 'Phone', 'Bag'],
  ['Palm', 'Palm', 'Towel', 'Umbrella', 'Chair', 'Bottle', 'Book'],
  ['Locker', 'Toolbox', 'Bench', 'Wheel', 'Box', 'Wrench', 'Hammer'],
  ['Workbench', 'Stool', 'Toolbox', 'Shelf', 'Hammer', 'Wrench', 'Box'],
  ['Board', 'Desk', 'Chair', 'Chair', 'Table', 'Bookshelf', 'Book', 'Pencil'],
  ['Spot', 'Spot', 'Path', 'Screen', 'Camera'],
  [],
]
export const props = [...new Set(sets.flat())].sort()
const seats = ['Couch', 'Bench', 'Bed', 'Chair', 'Stool']
const groups = {
  Book: 'Read',
  Phone: 'Text',
  Mug: 'Drink',
  Bottle: 'Drink',
  Glass: 'Drink',
  Pencil: 'Type',
  Keyboard: 'Type',
  Laptop: 'Type',
  Dumbbell: 'Stretch',
  Wrench: 'Explain',
  Hammer: 'Explain',
  Microphone: 'Greet',
  Camera: 'Read',
  Bag: 'Walk',
  Guitar: 'Explain',
  Bowl: 'Read',
  Kettle: 'Drink',
}
export const handheld = Object.keys(groups)
const woods = [0x93674b, 0x966446, 0xbc956e],
  fabric = [0x536572, 0x8c7973, 0xbeb5a4],
  metal = 0x353945
function buildProp(name) {
  const g = new T.Group()
  g.name = name
  function put(geo, color, x, y, z) {
    const m = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ color, roughness: 0.67, metalness: color === metal ? 0.45 : 0.03 }),
    )
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
    return m
  }
  const box = (x, y, z, w, h, d, c, r = 0) =>
    put(r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), c, x, y, z)
  const cylinder = (x, y, z, r, h, c, t = r) => put(new T.CylinderGeometry(t, r, h, 18), c, x, y, z)
  const legs = (w, d, h, c) => {
    for (const k of [-1, 1])
      for (const z of [-1, 1]) box(k * w * 0.425, h / 2, z * d * 0.396, 0.049, h, 0.049, c)
  }
  if (seats.includes(name)) {
    let w = { Couch: 1.94, Bed: 1.7, Bench: 1.46 }[name] || 0.56,
      d = name === 'Bed' ? 1.68 : 0.58
    legs(w, d, 0.35, woods[0])
    box(0, 0.35, 0, w, 0.16, d, fabric[0], 0.045)
    if (name !== 'Stool') {
      box(0, 0.64, -d * 0.43, w, 0.61, 0.13, fabric[0], 0.06)
      if (name === 'Couch' || name === 'Bed')
        for (let i of [-1, 1]) {
          box(i * w * 0.25, 0.48, 0, w * 0.48, 0.13, d * 0.86, fabric[2], 0.053)
          box(i * w * 0.25, 0.71, -d * 0.29, w * 0.48, 0.45, 0.17, fabric[2], 0.075).rotation.x = -0.11
          if (name === 'Couch') box(i * (w * 0.5 - 0.055), 0.5, 0, 0.145, 0.38, d, fabric[0], 0.069)
        }
    }
    g.userData.seat = d * 0.39
    g.userData.w = w
    g.userData.d = d
  } else if (['Table', 'Desk', 'Workbench', 'Island', 'Counter', 'Barre'].includes(name)) {
    legs(1.42, 0.66, 0.73, metal)
    box(0, 0.76, 0, 1.48, 0.08, 0.72, woods[1], 0.018)
    g.userData.w = 1.5
    if (['Counter', 'Island'].includes(name)) box(0, 0.36, 0, 1.4, 0.72, 0.67, 0x506356)
  } else if (
    ['Bookshelf', 'Shelf', 'Dresser', 'Toolbox', 'Locker', 'Fridge', 'Building'].includes(name)
  ) {
    let tall = name === 'Building',
      h = tall ? 6 : name === 'Dresser' || name === 'Toolbox' ? 0.96 : 1.89,
      w = tall ? 2.8 : 1
    box(0, h * 0.5, 0, w, h, 0.4, woods[0])
    g.userData.w = w
    for (let i = 0; i < 5; i++) {
      box(0, h * 0.2 * (i + 0.5), 0.21, w - 0.03, h * 0.2 - 0.04, 0.045, tall ? 0x8595a3 : 0x35343c)
      if (name.includes('helf'))
        for (let j = 0; j < 11; j++)
          box(
            -0.415 + j * 0.08,
            h * 0.2 * i + 0.155,
            0.27,
            0.063,
            0.19 + 0.04 * ((i + j) % 3),
            0.21,
            [0x824c35, 0xbd8140, 0xd1b998, 0x898765, 0x435967][(i * 7 + j) % 5],
            0.004,
          )
    }
  } else if (['Plant', 'Tree', 'Palm', 'Shrub'].includes(name)) {
    let h = name === 'Plant' ? 1 : name === 'Shrub' ? 0.47 : 2.5
    cylinder(0, 0.2, 0, 0.135, 0.4, 0x9b6c55, 0.19)
    cylinder(0, h * 0.52, 0, 0.05, h, woods[1], 0.037)
    for (let j = 0; j < 25; j++) {
      const r = j * 2.399
      const m = put(
        new T.SphereGeometry(1, 8, 6),
        [0x536944, 0x73894a, 0x324e33][j % 3],
        Math.sin(r) * 0.21 * h,
        h * (0.63 + j * 0.021),
        Math.cos(r) * 0.21 * h,
      )
      m.scale.set(0.07 * h, 0.23 * h, 0.06 * h)
      m.rotation.set(0, r, 1.12)
    }
  } else if (['Screen', 'Mirror', 'Television', 'Board'].includes(name)) {
    box(0, 1.42, 0, 1.86, 1.07, 0.1, metal, 0.04)
    box(
      0,
      1.42,
      0.052,
      1.79,
      0.99,
      0.012,
      name === 'Board' ? 0x294133 : name === 'Mirror' ? 0xbfcad2 : 0x151c2e,
    )
  } else if (['Towel', 'Rug', 'Mat', 'Path', 'Marker'].includes(name)) {
    const w = name === 'Marker' ? 0.2 : 2.1
    box(0, 0.005, 0, w, 0.009, w * 1.4, name === 'Rug' ? 0x938775 : 0x646a7a)
    for (let j of [-1, 1]) box(j * w * 0.45, 0.01, 0, 0.032, 0.006, w * 1.32, 0xe8d5b2)
    g.userData.flat = true
  } else if (name === 'Lamp' || name === 'Spot' || name === 'Umbrella') {
    cylinder(0, 0.035, 0, 0.21, 0.07, metal)
    cylinder(0, 0.81, 0, 0.02, 1.6, metal)
    cylinder(0, 1.65, 0, name === 'Umbrella' ? 1 : 0.245, 0.31, 0xffdea0, 0.157)
  } else if (['Mug', 'Bottle', 'Glass', 'Kettle', 'Bowl'].includes(name)) {
    cylinder(0, 0, 0, 0.043, 0.112, 0xf7ede1, name === 'Bowl' ? 0.1 : 0.046)
    cylinder(0, 0.057, 0, 0.039, 0.005, 0x512f1d)
    if (name === 'Mug') put(new T.TorusGeometry(0.029, 0.007, 8, 16), 0xffeddc, 0.047, 0, 0)
    if (name === 'Bottle') cylinder(0, 0.087, 0, 0.025, 0.076, 0x667589)
  } else if (name === 'Book') {
    for (let d of [-1, 1]) {
      const leaf = box(d * 0.069, 0, 0, 0.145, 0.194, 0.023, 0x7e492d, 0.006)
      leaf.rotation.y = d * 0.38
      box(d * 0.069, 0, -0.015, 0.133, 0.183, 0.012, 0xffefce).rotation.y = d * 0.38
    }
  } else if (name === 'Phone' || name === 'Laptop' || name === 'Keyboard' || name === 'Camera') {
    const w = name === 'Phone' ? 0.077 : 0.21
    box(0, 0, 0, w, 0.15, 0.015, 0x121619, 0.006)
    box(0, 0, -0.009, w - 0.009, 0.132, 0.004, 0x7fbbd9)
    if (name === 'Camera') cylinder(0, 0, 0.049, 0.052, 0.087, metal).rotation.x = Math.PI / 2
  } else if (['Dumbbell', 'Microphone', 'Pencil', 'Hammer', 'Wrench', 'Guitar', 'Bag'].includes(name)) {
    cylinder(0, 0, 0, 0.014, 0.25, metal)
    if (name !== 'Pencil') box(0, 0.1, 0, 0.11, 0.077, 0.072, woods[0], 0.015)
    if (name === 'Dumbbell') for (let i of [-1, 1]) cylinder(0, 0.11 * i, 0, 0.07, 0.056, metal)
    if (name === 'Guitar' || name === 'Bag') box(0, -0.15, 0, 0.25, 0.24, 0.1, woods[1], 0.05)
  } else {
    box(0, 0.34, 0, 0.6, 0.68, 0.59, metal, 0.03)
    if (name === 'Speaker' || name === 'Amplifier')
      for (let y of [0.18, 0.49]) cylinder(0, y, 0.31, 0.127, 0.055, 0x15151b).rotation.x = Math.PI / 2
  }
  return g
}
const layouts = [
  [-1.4, -1.55],
  [1.63, -2.12],
  [2.5, -0.38],
  [-2.72, -0.34],
  [0.25, -2.91],
  [0, 0],
  [1.8, 1.94],
  [-2, 1.94],
  [0.6, 2.3],
]
function dispose(g) {
  g.traverse((m) => {
    m.geometry?.dispose()
    m.material?.dispose()
  })
  g.removeFromParent()
}
export function environment(view, p) {
  if (view.world) dispose(view.world)
  const stage = p.stage,
    world = new T.Group(),
    objects = [],
    outside = stage >= 12 && stage <= 14
  view.scene.add(world)
  view.world = world
  view.objects = objects
  view.scene.background =
    stage === 19 ? new T.Color(0x00db43) : stage === 0 ? null : new T.Color(outside ? 0xb6d4e4 : 0x33333b)
  function roomPiece(x, y, z, w, h, d, color) {
    const m = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color, roughness: 0.84 }),
    )
    m.position.set(x, y, z)
    m.receiveShadow = true
    world.add(m)
    return m
  }
  if (stage > 0 && stage !== 19) {
    let color = outside
      ? [0x6f9250, 0x7d8281, 0xe2c187][stage - 12]
      : stage === 11 || stage === 18
        ? 0x292732
        : 0xa39180
    roomPiece(0, -0.064, 0, 12, 0.12, 10, color)
    if (!outside) {
      roomPiece(0, 1.7, -3.29, 8, 3.44, 0.12, stage === 11 ? 0x202238 : 0xafa9a5)
      roomPiece(-3.82, 1.7, 0, 0.12, 3.44, 6.6, 0x928e89)
      for (let i = 0; i < 9; i++) roomPiece(-3.66 + i * 0.087, 1.6, -3.17, 0.048, 3.2, 0.075, 0x6e5040)
      roomPiece(0, 0.09, -3.18, 7.7, 0.18, 0.07, 0xdcd9ce)
      for (let i = 0; i < 3; i++) {
        roomPiece(-1.8 + i * 0.64, 2, -3.19, 0.64, 1.7, 0.08, metal)
        roomPiece(-1.8 + i * 0.64, 2, -3.14, 0.57, 1.63, 0.05, 0xb1d6ef).material.emissive.set(0x8aa6b8)
      }
      for (let i = 0; i < 25; i++) roomPiece(0, 0, -3.3 + i * 0.31, 7.65, 0.002, 0.004, 0x634e43)
    }
  }
  const set =
    p.layouts[stage] ||
    sets[stage].map((name, i) => ({ name, x: layouts[i][0], z: layouts[i][1], rotation: 0 }))
  for (let spec of set) {
    const obj = buildProp(spec.name),
      y = handheld.includes(spec.name) ? 0.84 : 0
    obj.position.set(spec.x, y, spec.z)
    obj.rotation.y = spec.rotation || 0
    world.add(obj)
    if (y) roomPiece(spec.x, 0.358, spec.z, 0.34, 0.716, 0.34, 0x665443)
    objects.push({
      name: spec.name,
      x: spec.x,
      z: spec.z,
      rotation: spec.rotation || 0,
      obj,
      seat: obj.userData.seat,
      flat: obj.userData.flat,
      w: (obj.userData.w || 0.64) / 2 + 0.26,
      d: (obj.userData.d || 0.63) / 2 + 0.25,
    })
  }
}
export function hold(h, name) {
  if (h.held?.name === name || (!name && !h.held)) return
  if (h.held) dispose(h.held)
  h.held = null
  if (name && handheld.includes(name)) {
    h.held = buildProp(name)
    h.bones.RightHand.add(h.held)
    h.held.position.copy(h.base.RightHandMiddle1).multiplyScalar(0.75)
    h.held.position.y -= 0.026
    h.held.quaternion.copy(h.align.RightHand).invert()
  }
}
// A* on a local floor grid with inflated furniture footprints.
function route(start, end, objects, goal) {
  const res = 0.25,
    key = (x, z) => x + ':' + z,
    cell = (n) => Math.round(n / res)
  let first = { x: cell(start.x), z: cell(start.z), price: 0 },
    open = [first],
    seen = new Set(),
    last = first
  while (open.length && seen.size < 690) {
    open.sort((a, b) => b.score - a.score)
    const node = open.pop(),
      id = key(node.x, node.z)
    if (seen.has(id)) continue
    seen.add(id)
    last = node
    if (node.x === cell(end.x) && node.z === cell(end.z)) break
    for (let dx of [-1, 0, 1])
      for (let dz of [-1, 0, 1]) {
        const x = node.x + dx,
          z = node.z + dz
        if (
          Math.abs(x) > 13 ||
          Math.abs(z) > 11 ||
          seen.has(key(x, z)) ||
          objects.some(
            (o) =>
              !o.flat && o !== goal && Math.abs(o.x - x * res) < o.w && Math.abs(o.z - z * res) < o.d,
          )
        )
          continue
        const price = node.price + Math.hypot(dx, dz)
        open.push({
          x,
          z,
          price,
          score: price + Math.hypot(cell(end.x) - x, cell(end.z) - z),
          prev: node,
        })
      }
  }
  const path = []
  if (last.x === cell(end.x) && last.z === cell(end.z)) {
    path.push(V(end.x, 0, end.z))
    while (last.prev) {
      path.push(V(last.x * res, 0, last.z * res))
      last = last.prev
    }
  }
  return path.reverse()
}
const preferences = [
  'Sit Read Text Drink Look',
  'Type Text Drink',
  'Type Explain Sit',
  'Explain Listen Nod',
  'Explain Wave Point',
  'Walk Greet Look',
  'Stretch Squat Jump Run',
  'Dance Clap',
  'Dance Greet Explain',
  'Sit Drink',
  'Read Drink Sit',
  'Walk Look',
  'Look Text Shrug',
  'Walk Look Point',
  'Read Sit',
  'Sit Look',
  'Drink Type',
  'Stretch Walk Drink',
  'Read Sit Look',
  'Sit Explain Nod',
  'Type Point Stretch',
  'Walk Point Stretch',
  'Look Walk',
  'Wave Explain Clap',
  'Look Walk Read Text Drink Sit Stretch Wave Type Dance',
]
export const actions = [
  'Walk',
  'Look',
  'Wave',
  'Explain',
  'Sit',
  'Read',
  'Text',
  'Drink',
  'Type',
  'Stretch',
  'Squat',
  'Dance',
  'Nod',
  'Shrug',
  'Run',
  'Jump',
  'Point',
  'Greet',
  'Listen',
  'Clap',
]
export function profileWeights(index) {
  return Object.fromEntries(
    actions.map((k) => [
      k,
      preferences[index].split(' ').includes(k) ? 90 : ['Walk', 'Look', 'Stretch'].includes(k) ? 18 : 0,
    ]),
  )
}
export function decide(h, a, dt, scene) {
  const s = (h.brain ??= {
    t: 0,
    state: 'Choose',
    log: [],
    last: {},
    path: [],
    time: 0,
    energy: a.traits.Energy,
    attention: 0.2,
  })
  s.time += dt
  s.t += dt
  s.attention = clamp(s.attention + dt * 0.027)
  const policy = a.autoMods[a.autoProfile] || {},
    traits = a.traits,
    pos = h.root.position
  function phase(state) {
    s.state = state
    s.t = 0
  }
  if (s.state === 'Choose') {
    const weights = { ...profileWeights(a.autoProfile), ...policy.weights }
    const choices = []
    for (const k of actions) {
      if (!weights[k] || (a.age < 4 && ['Run', 'Jump', 'Squat', 'Dance'].includes(k))) continue
      let targets = scene.objects.filter((o) => (k === 'Sit' ? o.seat : groups[o.name] === k))
      if (['Sit', 'Read', 'Drink', 'Text', 'Type'].includes(k) && !targets.length) continue
      const target = targets.sort(
        (u, v) => Math.hypot(pos.x - u.x, pos.z - u.z) - Math.hypot(pos.x - v.x, pos.z - v.z),
      )[0]
      const recent = s.time - (s.last[k] ?? -1e3)
      let score = weights[k] * (recent < (policy.cool ?? 8) ? 0.025 : 1) * (0.76 + 0.46 * Math.random())
      if (s.log[0] === k) score *= 0.1
      if (['Walk', 'Run', 'Dance', 'Squat', 'Jump'].includes(k)) score *= 0.4 + s.energy + traits.Energy
      if (['Read', 'Sit', 'Drink'].includes(k)) score *= 0.9 + traits.Relaxation - s.energy * 0.55
      if (['Wave', 'Explain', 'Clap', 'Greet'].includes(k))
        score *= 0.15 + traits.Sociability + traits.Confidence * 0.45
      if (k === 'Look') score *= 0.18 + s.attention + traits.Curiosity * 0.65
      if (k === 'Sit' && ['Walk', 'Run'].includes(s.log[0])) score *= 1.6
      choices.push({ k, target, score })
    }
    const choice = choices.sort((u, v) => v.score - u.score)[0] || { k: 'idle' }
    s.goal = choice.k
    s.target = choice.target
    s.log.unshift(s.goal)
    s.log.length = Math.min(6, s.log.length)
    s.duration =
      mix(policy.min || 3, Math.max(policy.min || 3, policy.max || 9), Math.random()) *
      (0.75 + traits.Patience * 0.5)
    if (s.goal === 'Look') s.attention = 0
    let o = s.target
    if (o || s.goal === 'Walk' || s.goal === 'Run') {
      const end = o
        ? {
            x: o.x + Math.sin(o.rotation) * (o.seat || 0.58),
            z: o.z + Math.cos(o.rotation) * (o.seat || 0.58),
          }
        : { x: Math.random() * 4.8 - 2.4, z: Math.random() * 3.9 - 1.65 }
      s.path = route(pos, end, scene.objects, o)
    }
    phase(s.path.length ? 'Approach' : 'Perform')
  }
  const pose = {}
  function turn(angle) {
    h.root.rotation.y +=
      Math.atan2(Math.sin(angle - h.root.rotation.y), Math.cos(angle - h.root.rotation.y)) * clamp(dt * 6)
  }
  if (s.state === 'Approach') {
    const target = s.path[0],
      delta = target.clone().sub(pos),
      dist = delta.length(),
      v = (s.goal === 'Run' ? 1.9 : 0.61 + traits.Energy * 0.66) * dt
    if (dist > 0.04) turn(Math.atan2(delta.x, delta.z))
    pos.addScaledVector(delta.normalize(), Math.min(dist, v))
    if (dist <= v + 0.005) s.path.shift()
    blendPose(pose, action(s.goal === 'Run' ? 'Run' : 'Walk', s.t, a))
    if (!s.path.length) phase('Perform')
  } else {
    turn(s.target?.rotation || 0)
    const k = s.goal === 'Look' ? 'Look around' : s.goal
    const weight = clamp(Math.min(s.t, s.duration - s.t) / 0.6)
    if (k !== 'Walk' && k !== 'Run') {
      let g = action(k, s.t, a)
      const rest = action('idle', s.time, a)
      blendPose(rest, g, weight)
      Object.assign(pose, rest)
      if (s.target && handheld.includes(s.target.name) && weight > 0.6) {
        hold(h, s.target.name)
        s.target.obj.visible = false
        const clip = { Read: 'hcCard', Text: 'hcThumbSlide', Drink: 'hcCup', Type: 'hcTap' }[k]
        if (clip) blendPose(pose, action(clip, s.t % 1.6, a, 'Right'), 0.88)
      } else {
        hold(h, null)
        if (s.target) s.target.obj.visible = true
      }
      if (['Explain', 'Greet', 'Wave'].includes(k))
        blendPose(pose, action('e:Talk', s.t, a), traits.Expressiveness)
    } else s.duration = 0.1
    if (s.t >= s.duration) {
      s.last[s.goal] = s.time
      s.energy = clamp(s.energy + (['Run', 'Squat', 'Dance', 'Walk'].includes(k) ? -0.17 : 0.09))
      hold(h, null)
      if (s.target) s.target.obj.visible = true
      phase('Choose')
    }
  }
  s.pose = pose
  return s
}
