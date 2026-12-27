import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
const r = new T.WebGLRenderer({ antialias: true }),
  c = new T.PerspectiveCamera(34, 1, 0.01, 100),
  scene = new T.Scene()
document.body.append(r.domElement)
r.toneMapping = T.ACESFilmicToneMapping
r.setClearColor(0x383943)
let ctl = new OrbitControls(c, r.domElement)
c.position.set(0.45, 1.2, 3.76)
ctl.target.set(0, 0.84, 0)
ctl.update()
onresize = () => {
  c.aspect = innerWidth / innerHeight
  c.updateProjectionMatrix()
  r.setPixelRatio(Math.min(1.5, devicePixelRatio))
  r.setSize(innerWidth, innerHeight)
}
onresize()
const key = new T.DirectionalLight(0xffede1, 2.1)
key.position.set(-2, 4, 4)
const rim = new T.DirectionalLight(0xd2d2ff, 2.5)
rim.position.set(2, 3, -2)
scene.add(key, rim, new T.HemisphereLight(0xfff8ef, 0xaeb7dc, 1))
scene.environment = new T.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture
scene.environmentIntensity = 0.32
let mixer,
  playing = true,
  now = performance.now()
const b = document.querySelector('button')
new GLTFLoader().parse(
  Uint8Array.from(atob(document.querySelector('#model').textContent), (v) => v.charCodeAt(0)).buffer,
  '',
  (g) => {
    scene.add(g.scene)
    if (g.animations.length) {
      mixer = new T.AnimationMixer(g.scene)
      mixer.clipAction(g.animations[0]).play()
    }
    b.textContent = 'Pause'
    b.onclick = () => {
      playing = !playing
      b.textContent = playing ? 'Pause' : 'Play'
    }
    function anim(t) {
      if (playing) mixer?.update(Math.min(0.1, (t - now) / 1000))
      now = t
      ctl.update()
      r.render(scene, c)
      requestAnimationFrame(anim)
    }
    requestAnimationFrame(anim)
  },
  (e) => (b.textContent = e.message),
)
