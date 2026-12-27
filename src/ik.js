import { Euler, Quaternion, Vector3 } from 'three'
const V = () => new Vector3(),
  Q = () => new Quaternion()
const position = (bone) => bone.getWorldPosition(V())
const world = (bone) => bone.getWorldQuaternion(Q())
const localControl = (h, n) =>
  new Euler()
    .setFromQuaternion(
      h.pre[n].clone().invert().multiply(h.bones[n].quaternion).multiply(h.align[n].clone().invert()),
      'YXZ',
    )
    .toArray()
    .slice(0, 3)

// Freeze a pole and starting orientation when a drag starts, so that an
// almost-straight elbow does not suddenly change its plane of rotation.
export function limb(h, name) {
  const end = h.bones[name],
    mid = end.parent,
    top = mid.parent
  const p = position(top),
    m = position(mid),
    e = position(end)
  const axis = e.clone().sub(p).normalize()
  const arm = name.endsWith('Hand')
  let pole = m.clone().sub(p)
  pole.addScaledVector(axis, -axis.dot(pole))
  if (pole.length() < 0.018)
    pole = V()
      .set(arm ? (name.startsWith('Left') ? 0.32 : -0.32) : 0, 0, arm ? -1 : 1)
      .applyQuaternion(world(h.bones.Hips))
  return {
    p,
    e,
    arm,
    mid,
    top,
    end,
    pole: pole.normalize(),
    upper: p.distanceTo(m),
    lower: m.distanceTo(e),
    rotation: world(end),
  }
}
function aim(bone, child, target) {
  const p = position(bone),
    from = position(child).sub(p).normalize(),
    to = target.clone().sub(p).normalize()
  const turn = Q().setFromUnitVectors(from, to)
  bone.quaternion.copy(world(bone.parent).invert().multiply(turn).multiply(world(bone))).normalize()
  bone.updateMatrixWorld(true)
}
export function solveLimb(h, chain, goal) {
  const { p, pole, upper: a, lower: b, arm, top, mid, end, rotation } = chain
  const axis = goal.clone().sub(p)
  if (axis.lengthSq() < 1e-10) return {}
  // Bound the fold by the elbow/knee flexion limit. Project unreachable
  // targets onto the reach sphere instead of stretching bones.
  const minReach = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(arm ? 2.61 : 2.49))
  const span = Math.max(minReach, Math.min(axis.length(), a + b - 0.00001))
  axis.normalize()
  const projected = pole.clone().addScaledVector(axis, -axis.dot(pole))
  if (projected.lengthSq() < 1e-7)
    projected.crossVectors(axis, Math.abs(axis.y) < 0.9 ? V().set(0, 1, 0) : V().set(1, 0, 0))
  const along = (a * a - b * b + span * span) / (2 * span)
  const height = Math.sqrt(Math.max(0, a * a - along * along))
  const pivot = p.clone().addScaledVector(axis, along).addScaledVector(projected.normalize(), height)
  aim(top, mid, pivot)
  aim(mid, end, p.clone().addScaledVector(axis, span))
  end.quaternion.copy(world(mid).invert().multiply(rotation))
  end.updateMatrixWorld(true)
  return Object.fromEntries([top, mid, end].map((b) => [b.name, localControl(h, b.name)]))
}
