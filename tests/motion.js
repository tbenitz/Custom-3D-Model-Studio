import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { Group, Vector3 } from 'three'
import { initBase, skeleton, shape, sliders, expressions } from '../src/human.js'
import { preload } from '../src/bank.js'
import { actor, initial, hairSet, presets, profiles } from '../src/catalog.js'
import { bank, action, applyPose, evaluate, keyAt, setKey, needs } from '../src/motion.js'
import { limb, solveLimb } from '../src/ik.js'
import { decide, profileWeights } from '../src/stage.js'
globalThis.document = { getElementById: () => null }
globalThis.fetch = async (path) => {
  assert.match(path, /^assets\/\w+\.bin$/)
  return new Response(await fs.readFile(path))
}
await initBase()
assert.equal(expressions.length, 52)
assert.ok(hairSet.length >= 60)
assert.equal(presets.length, 8)
assert.ok(sliders.length > 180)
const controlNames = new Set(sliders.map((k) => k.key))
for (let i = 0; i < presets.length; i++) {
  const a = actor(i)
  for (const key of Object.keys(a.morph)) assert.ok(controlNames.has(key), 'Unbound slider ' + key)
  const { p } = shape(a)
  assert.ok(p.every(Number.isFinite))
}
console.log(
  sliders.length,
  'shape controls,',
  hairSet.length,
  'hair options,',
  presets.length,
  'starter shapes',
)
let a = actor(),
  project = initial()
const rig = skeleton(shape(a).p)
const h = { ...rig, root: new Group(), anim: [], sway: [], tilt: 0, velocity: 0, lastYaw: 0 }
h.root.add(h.bones.Hips)
await preload(bank.flatMap((m) => needs(m.id)))
const world = (n) => h.bones[n].getWorldPosition(new Vector3())
const setPose = (p) => applyPose(h, a, p, 0, 0, project, true)
for (const clip of bank) {
  const t = clip.duration * 0.41
  const pose = action(clip.id, t, a)
  assert.ok(Object.keys(pose).length > 0, clip.id)
  assert.ok(Object.values(pose).flat().every(Number.isFinite), clip.id)
  if (clip.id.startsWith('mc')) assert.equal(Object.keys(pose).length, 23)
  if (clip.id.startsWith('hc')) assert.equal(Object.keys(pose).length, 15)
  a.clip = clip.id
  setPose(evaluate(a, t, 'preview', project))
  assert.ok(
    h.skel.bones.every((b) => b.matrixWorld.elements.every(Number.isFinite)),
    clip.id,
  )
}
a.clip = 'mc02_01'
setPose(evaluate(a, 0.35, 'preview', project))
assert.ok(world('Head').y > 1.35)
assert.ok(world('LeftFoot').y < 0.29 && world('RightFoot').y < 0.29)
assert.ok(world('RightHand').y < world('RightArm').y)
console.log('Sampled all', bank.length, 'motion entries on the fitted rig')
a.clip = 'idle'
for (const name of ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']) {
  const pose = evaluate(a, 0, 'preview', project)
  setPose(pose)
  const chain = limb(h, name)
  const goal = chain.e.clone().add(new Vector3(0, 0.085, 0.09))
  const solved = solveLimb(h, chain, goal)
  setPose({
    ...pose,
    ...solved,
    absolute: true,
    $: h.bones.Hips.position.clone().sub(h.base.Hips).toArray(),
  })
  assert.ok(
    world(name).distanceTo(goal) < 0.001,
    name + ' must reach the target after applying the authored controls',
  )
  const far = chain.p.clone().add(new Vector3(0, 5, 0))
  solveLimb(h, chain, far)
  assert.ok(world(name).distanceTo(chain.p) <= chain.upper + chain.lower + 0.0001)
}
const keys = []
setKey(keys, 2, [1], 'Linear')
setKey(keys, 0, [0], 'Linear')
setKey(keys, 2, [2], 'Linear')
assert.equal(keys.length, 2)
assert.equal(keyAt(keys, 1)[0], 1)
keys[0].ease = 'Step'
assert.equal(keyAt(keys, 1)[0], 0)
a.blocks = [{ id: 'e:Smile', t: 0, len: 1, lane: 'Expression', weight: 0.9 }]
assert.ok(evaluate(a, 0.5, 'sequence', project)['@mouthSmileLeft'][0] > 0.65)
a.mix.Expression = { mute: true }
assert.equal(evaluate(a, 0.5, 'sequence', project)['@mouthSmileLeft'][0], a.face.mouthSmileLeft)
assert.equal(profiles.length, 25)
for (let i = 0; i < profiles.length; i++) assert.ok(Object.values(profileWeights(i)).some((v) => v > 0))
a.autoMods[0] = {
  weights: Object.fromEntries(Object.keys(profileWeights(0)).map((k) => [k, k === 'Read' ? 100 : 0])),
}
const state = decide(h, a, 0.016, { objects: [] })
assert.notEqual(state.goal, 'Read')
h.brain = null
const book = {
  name: 'Book',
  x: 1,
  z: 0.3,
  rotation: 0,
  flat: false,
  w: 0.35,
  d: 0.35,
  obj: { visible: true },
}
const chair = {
  name: 'Chair',
  x: 0.5,
  z: 0.4,
  rotation: 0,
  flat: false,
  w: 0.3,
  d: 0.3,
  obj: { visible: true },
}
const plan = decide(h, a, 0.016, { objects: [book, chair] })
assert.equal(plan.goal, 'Read')
assert.equal(plan.state, 'Approach')
assert.ok(plan.path.length > 0)
assert.ok(
  plan.path.every((p) => Math.abs(p.x - chair.x) >= chair.w || Math.abs(p.z - chair.z) >= chair.d),
)
console.log('Passed limb reach, key interpolation, layer muting and prop-aware routing checks')
