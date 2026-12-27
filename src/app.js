import { limb, solveLimb } from './ik.js'
import { urlFor } from './resources.js'
import * as T from 'three'
import { I } from './icons.js'
import { get, preload, blobURL, clearModels } from './bank.js'
import {
  buildActor,
  initBase,
  disposeActor,
  canvas,
  sliders,
  expressions,
  V,
  Q,
  quat,
  dab,
  pattern,
  clothSlots,
} from './human.js'
import {
  initial,
  actor,
  presets,
  motion,
  hand,
  hairSet,
  label,
  items,
  title,
  qualities,
  profiles,
  scenes,
  lights,
  mix,
  clamp,
  sides,
  digits,
} from './catalog.js'
import {
  applyPose,
  capturePose,
  recordSample,
  evaluate,
  prepare,
  action,
  expressionsList,
  findClip,
  bank,
  defaultLane,
  channels,
  keyAt,
  setKey,
  fits,
} from './motion.js'
import { studio } from './render.js'
import { decide, environment, actions, profileWeights, props, hold, handheld } from './stage.js'
import { fitPhotos, projectSkin, releaseVision, snapshot, trackVideo } from './vision.js'
import {
  db,
  download,
  dataURL,
  json,
  bake,
  gltf,
  exportObj,
  exportBVH,
  viewer,
  loadAsset,
  importMotion,
  analyze,
} from './io.js'

const $ = (q) => document.querySelector(q),
  $$ = (q) => [...document.querySelectorAll(q)],
  pi = Math.PI
const pages = ['Create', 'Customize', 'Hair', 'Wardrobe', 'Animate', 'Sequence', 'Autopilot', 'Library']
const headings = [
  'Create character',
  'Customize',
  'Hair & grooming',
  'Wardrobe',
  'Animation',
  'Sequencer',
  'Autopilot',
  'Export & library',
]
const symbols = [
  'UserRoundPlus',
  'SlidersHorizontal',
  'Scissors',
  'Shirt',
  'PersonStanding',
  'GalleryVerticalEnd',
  'Bot',
  'FolderOpen',
]
let P = initial(),
  A = P.actors[0],
  view,
  humans = [],
  H,
  ui = 0,
  sub = ['', 'Body', 'Styles', 'Outfit', 'Clips', 'Clips', 'Behavior', 'Export'],
  tool = 'Orbit',
  focus = 'Portrait',
  angle = 0.32,
  wire,
  ref = 0,
  refMode = 'Side',
  refAlpha = 0.48
let t = 0,
  playing = true,
  mode = 'preview',
  rate = 1,
  rendering = false,
  busy = 0,
  initialized = false,
  selected = 'RightArm',
  selKey = 0,
  selBlock = -1,
  chosen = 'Walk',
  lane = 'Body',
  curveAxis = 0,
  scale = 1,
  clipboard,
  search = '',
  filter = 'All',
  clipSearch = '',
  showRig = false,
  rigHelper,
  paint = '#9a4638',
  radius = 3,
  strength = 0.75,
  sym = true,
  stageTab = 'Scene',
  photoStrength = 0.8,
  showGuide = false
let currentCapture,
  rec,
  imported,
  audio = new Audio(),
  videoRecorder,
  recordData,
  videoURL,
  fitTimer,
  simulation = null,
  trackLive,
  bright = 1,
  envIndex = 0,
  selector,
  dirty = 0,
  oldest,
  assetsAdded = [],
  autoText = '',
  panelHold = false
const history = [],
  future = [],
  snap = () => structuredClone(P)
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
let bindings = {},
  bindingID = 0
function bind(fn, type = 'click') {
  let id = 'cb' + ++bindingID
  bindings[id] = [fn, type]
  return 'data-' + type + '="' + id + '"'
}
function into(target, content) {
  const el = typeof target === 'string' ? $(target) : target
  if (!el) return
  el.innerHTML = content
  for (let n of el.querySelectorAll('[data-click],[data-input],[data-change],[data-dblclick]'))
    for (const [key, v] of Object.entries(n.dataset)) {
      if (!bindings[v]) continue
      const [fn, type] = bindings[v]
      n.addEventListener(type, (e) => {
        try {
          const p = fn(e)
          p?.catch?.(fail)
        } catch (err) {
          fail(err)
        }
      })
      delete bindings[v]
    }
  for (let im of el.querySelectorAll('img[data-thumb]'))
    blobURL(im.dataset.thumb + '_thumb.webp').then((u) => {
      if (u) im.src = u
    })
}
const B = (icon, caption, fn, cls = '', tip = '', active = false) =>
  `<button ${bind(fn)} class="${cls} ${active ? 'active' : ''} ${caption ? '' : 'icon'}" title="${esc(tip || caption)}" aria-label="${esc(tip || caption || icon)}">${I(icon)}${esc(caption)}</button>`
const icon = (name, tip, fn, active = false, cls = '') => B(name, '', fn, cls, tip, active)
const btn = (caption, fn, i = '', cls = 'solid') => B(i, caption, fn, cls)
const row = (...s) => '<div class="row">' + s.join('') + '</div>',
  line = (...s) => '<div class="line wrap">' + s.join('') + '</div>',
  spread = (...s) => '<div class="spread">' + s.join('') + '</div>',
  labelled = (s) => '<div class="label">' + esc(s) + '</div>',
  hint = (s) => '<p>' + esc(s) + '</p>',
  grow = '<div class="grow"></div>',
  sep = '<span class="sep"></span>',
  hr = '<hr>'
const tabs = (names, value, fn) =>
  '<div class="tabs">' + names.map((s) => B('', s, () => fn(s), '', s, s === value)).join('') + '</div>'
const tab = (names) =>
  tabs(names, sub[ui], (v) => {
    sub[ui] = v
    search = ''
    panel(true)
    timeline()
    transport()
  })
const details = (name, content, open = false) =>
  `<details ${open ? 'open' : ''}><summary>${esc(name)}</summary>${content}</details>`
const sel = (name, list, val, fn) =>
  `<label class="field">${esc(name)}<select aria-label="${esc(name)}" ${bind((e) => fn(e.target.value, e.target.selectedIndex), 'change')}>${list.map((v) => `<option ${v === val ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`
const num = (name, v, fn, min = -10, max = 10, step = 0.1) =>
  `<label class="field">${esc(name)}<input type="number" value="${+v.toFixed(3)}" min="${min}" max="${max}" step="${step}" ${bind((e) => fn(clamp(+e.target.value, min, max)), 'change')}></label>`
const ck = (name, v, fn) =>
  `<label class="field">${esc(name)}<input type="checkbox" ${v ? 'checked' : ''} ${bind((e) => fn(e.target.checked), 'change')}></label>`
const range = (name, v, min, max, step, fn, unit = '') => {
  const display = (n) => +(+n).toFixed(3) + unit
  return `<label class="range">${spread(esc(name), '<span class="val">' + display(v) + '</span>')}<input type="range" min="${min}" max="${max}" value="${v}" step="${step}" style="--value:${(100 * (v - min)) / (max - min)}%" ${bind(
    (e) => {
      let el = e.target,
        n = +el.value
      el.style.setProperty('--value', (100 * (n - min)) / (max - min) + '%')
      el.closest('label').querySelector('.val').textContent = display(n)
      return fn(n)
    },
    'input',
  )}></label>`
}
const color = (name, v, fn) =>
  `<label class="field">${esc(name)}<input type="color" value="${esc(v)}" ${bind((e) => fn(e.target.value), 'change')}></label>`
const srch = (v, fn, placeholder = 'Search') =>
  `<div class="search">${I('Search', 15)}<input aria-label="${esc(placeholder)}" type="text" placeholder="${esc(placeholder)}" value="${esc(v)}" ${bind((e) => fn(e.target.value), 'input')}></div>`
const card = (name, id, fn, on = false, url = '') =>
  `<button title="${esc(name)}" class="${on ? 'active' : ''}" ${bind(fn)}>${url ? '<img alt="" src="' + esc(url) + '">' : id ? '<img alt="" data-thumb="' + esc(id) + '">' : '<div class="preview">' + I('X') + '</div>'}<span class="cap">${esc(name)}</span>${on ? '<span class="tick">' + I('Check', 12, 3) + '</span>' : ''}</button>`
const tick = () => new Promise((r) => requestAnimationFrame(r))
let toastTimer
function toast(s, duration = 3500) {
  let el = $('#toast')
  el.textContent = s
  el.className = 'show'
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.className = ''), duration)
}
function fail(e) {
  console.error(e)
  toast(e?.message || String(e), 7500)
  if ($('[data-report]')) $('[data-report]').textContent = e.message || e
}
const dialog = $('dialog')
function popup(name, inner) {
  into('#modal', spread('<h2>' + esc(name) + '</h2>', icon('X', 'Close', close)) + inner)
  if (!dialog.open) dialog.showModal()
}
function close() {
  dialog.close()
}
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) close()
})
function ask(name, value, fn) {
  popup(
    name,
    `<input id="answer" type="text" value="${esc(value)}" maxlength="75">${row(
      grow,
      btn('Cancel', close),
      btn(
        'Apply',
        () => {
          let v = $('#answer').value.trim()
          if (v) {
            close()
            return fn(v)
          }
        },
        'Check',
        'primary',
      ),
    )}`,
  )
  $('#answer').select()
  $('#answer').onkeydown = (e) => {
    if (e.key === 'Enter') $('#modal .primary').click()
  }
}
function confirmIt(name, detail, fn) {
  popup(
    name,
    hint(detail) +
      row(
        grow,
        btn('Cancel', close),
        btn(
          'Continue',
          () => {
            close()
            return fn()
          },
          'ArrowRight',
          'primary',
        ),
      ),
  )
}
function file(accept, fn, multiple = false) {
  const f = document.createElement('input')
  f.type = 'file'
  f.accept = accept
  f.multiple = multiple
  f.onchange = () => {
    if (f.files.length) Promise.resolve(fn(multiple ? [...f.files] : f.files[0])).catch(fail)
  }
  f.click()
}
const now = () => performance.now()
let autoSave,
  storage = true,
  moveStamp = 0
function changed() {
  dirty++
  let n = $('.saved')
  if (n) n.innerHTML = I('HardDrive', 14) + ' Saving…'
  clearTimeout(autoSave)
  autoSave = setTimeout(() => persist(), 800)
}
async function persist() {
  try {
    const rev = dirty
    await db('put', P, 'current')
    if (rev === dirty) {
      dirty = 0
      storage = true
    }
  } catch {
    storage = false
  }
  if ($('.saved'))
    $('.saved').innerHTML = storage ? I('CloudCheck', 15) + ' Saved locally' : 'Use project export'
}
function remember(continuous = false) {
  if (!continuous || now() - moveStamp > 520) {
    history.push(snap())
    if (history.length > (P.audio || A.photos.length || A.custom.length ? 6 : 26)) history.shift()
    future.length = 0
  }
  moveStamp = continuous ? now() : 0
  changed()
}
function edit(obj, k, val, rebuild = false) {
  remember(true)
  obj[k] = val
  if (rebuild) queueFit()
}
const slider = (s, o, k, d = 0, min = 0, max = 1, step = 0.01, rebuild = false) =>
  range(s, o[k] ?? d, min, max, step, (v) => edit(o, k, v, rebuild))
function queueFit(reset = false) {
  clearTimeout(fitTimer)
  fitTimer = setTimeout(() => refit(reset).catch(fail), 125)
}
let buildNo = 0
async function createHuman(a) {
  await prepare(a)
  const h = await buildActor(a, P.quality)
  await projectSkin(a, h)
  return h
}
function setRig() {
  if (rigHelper) {
    rigHelper.removeFromParent()
    rigHelper.dispose()
    rigHelper = null
  }
  if (showRig && H) {
    rigHelper = new T.SkeletonHelper(H.root)
    rigHelper.material.depthTest = false
    rigHelper.renderOrder = 100
    view.scene.add(rigHelper)
  }
}
async function refit(reset = false) {
  if (!view) return
  const generation = ++buildNo,
    idx = P.active,
    a = A
  busy++
  status()
  try {
    const h = await createHuman(a)
    if (generation !== buildNo || a !== A) {
      disposeActor(h)
      return
    }
    const old = humans[idx]
    if (old) disposeActor(old)
    humans[idx] = H = h
    view.scene.add(h.root)
    h.root.position.x = A.position
    setRig()
    if (reset) view.frame(H, focus, angle)
    if (initialized) {
      draw(0)
      status()
    }
  } finally {
    busy--
    status()
  }
}
async function rebuild(p) {
  if (!p || p.version !== 1 || !Array.isArray(p.actors) || p.actors.length < 1 || p.actors.length > 6)
    throw Error('Choose a project saved by ANIMA.')
  if (!p.actors[p.active] || !Number.isFinite(p.seconds) || p.seconds <= 0)
    throw Error('Invalid project timing or cast.')
  for (const a of p.actors) {
    if (!a.wear || !a.keys || !a.mix || !Array.isArray(a.photos) || !Array.isArray(a.blocks))
      throw Error('Incomplete character data.')
    const media = [
      a.photos.flatMap((v) => [v.src, v.fit?.patch]),
      Object.values(a.decals || {}),
      p.audio?.src,
    ].flat()
    if (media.some((v) => v && !String(v).startsWith('data:')))
      throw Error('Project media must be embedded.')
  }
  if (imported) {
    imported.pivot.removeFromParent()
    imported = null
  }
  simulation = null
  trackLive = null
  selBlock = -1
  ref = 0
  selected = 'RightArm'
  buildNo++
  clearTimeout(fitTimer)
  playing = false
  t = 0
  setMode('preview')
  P = p
  A = p.actors[p.active] || p.actors[0]
  for (let h of humans) disposeActor(h)
  humans = []
  view.settings(P)
  environment(view, P)
  for (let a of P.actors) {
    let h = await createHuman(a)
    view.scene.add(h.root)
    humans.push(h)
    h.root.position.x = a.position
  }
  H = humans[P.active]
  setRig()
  syncAudio()
  view.frame(H, focus, angle)
  renderUI()
  draw(0)
  changed()
}
function undo(redo = false) {
  let h = redo ? future : history
  if (!h.length) return toast(redo ? 'No changes to redo' : 'No changes to undo')
  ;(redo ? history : future).push(snap())
  return rebuild(h.pop())
}
function status() {
  if (!view) return
  const tris = H ? Object.values(H.meshes).reduce((n, m) => n + m.geometry.index.count / 3, 0) : 0
  $('footer').innerHTML =
    `<span><i class="dot"></i> ${busy ? 'Fitting character…' : view.backend}</span><span class="optional">${esc(qualities[P.quality])}</span><span id="fps"></span>${grow}<span class="optional">${Math.round(tris).toLocaleString()} triangles</span><span class="optional">${H?.names.length || 0} joints</span>${sep}<span class="line">${I('Lock', 11)} On device</span>`
}
function header() {
  into(
    '#file',
    `<button ${bind(projectMenu)} title="Project menu">${I('Folder', 16)}<span class="ell">${esc(P.title)}</span>${I('ChevronDown', 14)}</button><span class="saved">${storage ? I('CloudCheck', 15) + (dirty ? ' Saving…' : ' Saved locally') : 'Local save unavailable'}</span>`,
  )
  into(
    '#commands',
    icon('Undo2', 'Undo · Ctrl Z', () => undo()) +
      icon('Redo2', 'Redo · Ctrl Shift Z', () => undo(true)) +
      sep +
      icon('Save', 'Save a version · Ctrl S', saveVersion) +
      icon('Settings', 'Studio settings', settings) +
      B('Share', 'Export', () => go(7, 'Export'), 'primary'),
  )
  into(
    'nav',
    pages
      .map(
        (s, i) =>
          (i === 4 || i === 7 ? '<div class="rule"></div>' : '') +
          `<button class="${i === ui ? 'active' : ''}" ${bind(() => go(i))} title="${headings[i]}">${I(symbols[i], 21, 1.68)}<span>${s}</span></button>`,
      )
      .join('') +
      grow +
      icon('Keyboard', 'Keyboard shortcuts', help),
  )
}
function projectMenu() {
  popup(
    'Project',
    btn(
      'Rename project',
      () =>
        ask('Project name', P.title, (v) => {
          remember()
          P.title = v
          header()
        }),
      'SquarePen',
      'solid wide',
    ) +
      row(
        btn(
          'New project',
          () =>
            confirmIt(
              'New project',
              'The current session will be replaced. Save a version first if needed.',
              () => {
                remember()
                return rebuild(initial())
              },
            ),
          'FilePlus',
        ),
        btn(
          'Open file',
          () => {
            close()
            openProject()
          },
          'FolderOpen',
        ),
      ) +
      row(btn('Save a version', saveVersion, 'Save'), btn('Project file', saveProject, 'Download')) +
      hr +
      spread('<h3>Cast</h3>', btn('Add actor', addActor, 'Plus', 'soft tiny')) +
      castMenu() +
      hr +
      btn(
        'Open local library',
        () => {
          close()
          go(7, 'Projects')
        },
        'Folder',
        'wide solid',
      ),
  )
}
function castMenu() {
  return P.actors
    .map((a, i) =>
      row(
        B(
          'UserRound',
          a.name,
          () => {
            selectActor(i)
            close()
          },
          'grow',
          '',
          a === A,
        ),
        icon(a.visible ? 'Eye' : 'EyeOff', 'Toggle visibility', () => {
          remember()
          a.visible = !a.visible
          projectMenu()
        }),
        icon('Copy', 'Duplicate actor', () => addActor(i)),
        P.actors.length > 1
          ? icon('Trash2', 'Remove actor', async () => {
              remember()
              P.actors.splice(i, 1)
              P.active = 0
              close()
              await rebuild(P)
            })
          : '',
      ),
    )
    .join('')
}
function selectActor(i) {
  P.active = i
  A = P.actors[i]
  H = humans[i]
  selBlock = -1
  selected = 'RightArm'
  ref = 0
  setRig()
  frame(focus)
  renderUI()
  changed()
}
async function addActor(i) {
  if (humans.length >= 6) return toast('This scene already contains six actors.')
  close()
  remember()
  let a = Number.isInteger(i) ? structuredClone(P.actors[i]) : actor(humans.length % 8)
  if (Number.isInteger(i)) a.name += ' copy'
  const h = await createHuman(a)
  view.scene.add(h.root)
  P.actors.push(a)
  humans.push(h)
  for (let [j, one] of P.actors.entries()) {
    one.position = (j - (humans.length - 1) * 0.5) * 0.93
    humans[j].root.position.x = one.position
  }
  selectActor(humans.length - 1)
  frame('Scene')
  changed()
}
function frame(name, theta = angle) {
  if (!H) return
  focus = name
  angle = theta
  view.frame(H, name, theta)
  overlays()
}
function setTool(s) {
  tool = s
  pendingScreen = true
  view.ctl.enabled = ['Orbit', 'Pan'].includes(s)
  view.ctl.mouseButtons.LEFT = s === 'Pan' ? T.MOUSE.PAN : T.MOUSE.ROTATE
  view.screen.style.cursor = view.ctl.enabled ? 'grab' : 'crosshair'
  overlays()
}
function togglePanel() {
  document.body.classList.toggle('hide-panel')
  overlays()
}
function full() {
  document.body.classList.toggle('full')
  overlays()
}
function overlays() {
  if (!view) return
  into(
    '#topbar',
    `<button ${bind(projectMenu)}>${I('UserRound', 15)} ${esc(A.name)} ${I('ChevronDown', 13)}</button><button ${bind(() => stageDialog('Scene'))}>${I('Box', 15)} ${esc(scenes[P.stage])} ${I('ChevronDown', 13)}</button>`,
  )
  into(
    '#orientation',
    icon('Camera', 'Camera and photography', () => stageDialog('Camera')) +
      icon('Sun', 'Lighting', () => stageDialog('Light')) +
      icon('PanelRightOpen', 'Toggle controls', togglePanel) +
      icon(
        document.body.classList.contains('full') ? 'Minimize' : 'Maximize',
        'Fullscreen viewport · F',
        full,
      ),
  )
  into(
    '#tools',
    icon('Orbit', 'Orbit · drag', () => setTool('Orbit'), tool === 'Orbit') +
      icon('Hand', 'Pan', () => setTool('Pan'), tool === 'Pan') +
      icon('ZoomIn', 'Zoom in', () => zoom(0.78)) +
      icon('ZoomOut', 'Zoom out', () => zoom(1.24)) +
      '<hr>' +
      icon('Focus', 'Frame actor · Home', () => frame(focus, 0)) +
      icon(
        'Grid3x3',
        'Floor grid · G',
        () => {
          view.grid.visible = !view.grid.visible
          overlays()
        },
        view.grid.visible,
      ) +
      icon(
        'Bone',
        'Show skeleton',
        () => {
          showRig = !showRig
          setRig()
          overlays()
        },
        showRig,
      ),
  )
  into(
    '#focus',
    [
      ['ScanFace', 'Face'],
      ['UserRound', 'Portrait'],
      ['PersonStanding', 'Full body'],
    ]
      .map(([i, n]) => B(i, n, () => frame(n), '', n, focus === n))
      .join('') +
      sep +
      icon('RotateCw', 'Turn view by 90°', () => frame(focus, view.ctl.getAzimuthalAngle() + pi / 2)),
  )
  into(
    '#stageInfo',
    mode === 'auto'
      ? '<div class="hud" id="task" style="padding:9px 12px">Choosing an action</div>'
      : `<div><span class="name">${esc(A.name)}</span><br><small>${A.height} cm &nbsp;·&nbsp; ${A.age} yr</small></div>`,
  )
  $('#lens').innerHTML = `${Math.round(18 / Math.tan((P.fov * pi) / 360))} mm`
  const c = $('#compare')
  c.className = refMode === 'Overlay' ? 'overlay' : ''
  c.innerHTML =
    A.photos.length && [0, 1].includes(ui) && refMode !== 'Hidden'
      ? `<img style="opacity:${refMode === 'Overlay' ? refAlpha : 1}" src="${esc((A.photos[ref] || A.photos[0]).src)}">`
      : ''
}
function zoom(factor) {
  let d = view.camera.position.clone().sub(view.ctl.target)
  view.camera.position.copy(view.ctl.target).addScaledVector(d, factor)
  view.ctl.update()
}
function go(n, tabName) {
  if (tabName) sub[n] = tabName
  if (n !== ui) {
    search = ''
    ui = n
    setTool('Orbit')
  }
  document.body.classList.remove('hide-panel')
  if (n === 5 && mode !== 'sequence') {
    setMode('sequence')
    frame('Full body', 0.11)
  } else if (n === 4 && mode !== 'preview') {
    setMode('preview')
    frame('Full body', 0.18)
  } else if (n === 4 && focus === 'Portrait') frame('Full body', 0.18)
  if (n === 2) frame('Face', 0.3)
  if (n === 3) frame('Full body', 0.26)
  renderUI(true)
}
function renderUI(top = false) {
  header()
  overlays()
  transport()
  timeline()
  panel(top)
  status()
}
function panel(top = false) {
  const el = $('#inspector'),
    y = top ? 0 : el.scrollTop
  into(
    '#heading',
    '<h1>' + headings[ui] + '</h1>' + icon('PanelRightClose', 'Collapse inspector', togglePanel),
  )
  into(
    el,
    [
      createPanel,
      customPanel,
      hairPanel,
      outfitPanel,
      animationPanel,
      sequencePanel,
      autoPanel,
      exportPanel,
    ][ui](),
  )
  el.scrollTop = y
  if (search && $('#grid'))
    for (let bt of $$('#grid button')) bt.hidden = !bt.title.toLowerCase().includes(search.toLowerCase())
  if (ui === 4 || ui === 5) afterMotionPanel()
  if (ui === 7 && sub[ui] === 'Projects') localProjects().catch(fail)
  if ($('#drop')) dropzone()
}
function length() {
  return mode === 'sequence'
    ? P.seconds
    : mode === 'auto'
      ? 1e5
      : Math.max(
          (ui === 4 && sub[4] === 'Pose') || Object.keys(A.keys).length ? P.seconds : 0,
          findClip(A, A.clip).duration,
          A.hand ? findClip(A, A.hand).duration : 0,
          P.audio?.duration || 0,
        )
}
function syncAudio() {
  if (P.audio) {
    if (audio.getAttribute('src') !== P.audio.src) audio.src = P.audio.src
    audio.currentTime = Math.min(t, P.audio.duration)
    audio.playbackRate = rate
    audio.muted = !!A.mix.Audio?.mute
    if (playing) audio.play().catch(() => {})
    else audio.pause()
  } else {
    audio.pause()
    audio.removeAttribute('src')
  }
}
function play(on = !playing) {
  playing = on
  if (on && t >= length()) t = 0
  syncAudio()
  transport()
}
function seek(n, stop = true) {
  if (stop) playing = false
  t = clamp(n, 0, length())
  syncAudio()
  transport()
  syncCursor()
  draw(0)
  if (ui === 4 && sub[4] === 'Pose') panel()
}
function setMode(next) {
  if (next !== mode) {
    simulation = null
    for (let [i, h] of humans.entries()) {
      hold(h, null)
      h.brain = null
      h.root.position.set(P.actors[i]?.position || 0, 0, 0)
      h.root.rotation.y = 0
    }
    for (let o of view.objects) o.obj.visible = true
    t = 0
    mode = next
    syncAudio()
    overlays()
    transport()
  }
}
function transport() {
  const clip =
    mode === 'sequence' ? 'Sequence' : mode === 'auto' ? 'Autopilot' : findClip(A, A.clip).label
  into(
    '#transport',
    `<button id="playing" ${bind(() => go(4, 'Clips'))}><span class="dot"></span><span class="ell">${esc(clip)}</span>${I('ChevronDown', 13)}</button>` +
      sep +
      icon('SkipBack', 'Beginning', () => seek(0)) +
      icon('StepBack', 'Previous frame', () => seek(t - 1 / 30), false, 'optional') +
      icon(
        playing ? 'Pause' : 'Play',
        playing ? 'Pause · Space' : 'Play · Space',
        () => play(),
        false,
        'play',
      ) +
      icon('StepForward', 'Next frame', () => seek(t + 1 / 30), false, 'optional') +
      icon(
        'Repeat2',
        'Loop playback',
        () => {
          P.loop = !P.loop
          changed()
          transport()
        },
        P.loop,
      ) +
      `<div class="readout"><b id="time"></b><span> / ${mode === 'auto' ? 'Live' : length().toFixed(1) + 's'}</span></div><input aria-label="Scrub time" id="scrub" type="range" min="0" max="${length()}" step=".001" ${mode === 'auto' ? 'disabled' : ''}>` +
      B(
        '',
        rate + '×',
        () => {
          rate = { 1: 1.5, 1.5: 2, 2: 0.25, 0.25: 0.5, 0.5: 1 }[rate]
          audio.playbackRate = rate
          transport()
        },
        'tiny',
        'Playback speed',
      ) +
      sep +
      icon(
        rec ? 'CircleStop' : 'Circle',
        rec ? 'Finish take' : 'Record editable take',
        toggleTake,
        !!rec,
        rec ? 'danger' : '',
      ) +
      icon('Video', 'Record viewport video', toggleVideo, !!videoRecorder),
  )
  $('#scrub').oninput = (e) => {
    playing = false
    audio.pause()
    t = +e.target.value
    syncCursor()
    draw(0)
  }
  $('#scrub').onchange = () => seek(t)
  syncCursor()
}
function syncCursor() {
  if (!$('#time')) return
  $('#time').textContent = t.toFixed(2) + 's'
  let r = $('#scrub')
  r.value = t
  r.style.setProperty('--value', Math.min(100, (t / length()) * 100) + '%')
  let head = $('#playhead')
  if (head) head.style.left = 'calc(142px + (100% - 142px) * ' + clamp(t / P.seconds) + ')'
  if ($('#frame')) $('#frame').textContent = 'F ' + Math.round(30 * t)
}
function createPanel() {
  let list = presets
    .map((p, i) =>
      card(
        p.name || 'Mira',
        '',
        () => usePreset(i),
        i === A.preset,
        urlFor('assets/muse' + i + '.webp', 'image/webp'),
      ),
    )
    .join('')
  return (
    `<button id="drop" class="drop" ${bind(() => file('image/*', generate, true))}><span class="badge">${I('ImagePlus', 30, 1.55)}</span><strong>Create from photos</strong><small>Drop images here or click to browse</small></button>` +
    spread(
      B('Images', 'Guided set', guided, 'minor'),
      B('Camera', 'Webcam', () => captureDialog('photo'), 'minor'),
      B('Box', 'Import 3D', importDialog, 'minor'),
    ) +
    (A.photos.length ? referencePanel() : '') +
    spread(labelled('Starter characters'), B('Dices', 'Randomize', randomize, 'minor accent')) +
    '<div class="cards">' +
    list +
    '</div>' +
    row(
      btn('Add to scene', addActor, 'UserRoundPlus', 'solid grow'),
      btn('Customize', () => go(1), 'SlidersHorizontal', 'soft grow'),
    ) +
    details(
      'Photo fitting options',
      range('Blend strength', photoStrength, 0, 1, 0.01, (v) => (photoStrength = v)) +
        hint(
          'Use a clear front portrait, then add a three-quarter view or a head-to-toe photo. Reference files stay on your device. Use photos you own or have permission to use.',
        ),
    ) +
    hint('Choosing a starter replaces the selected character. Undo restores the previous one.')
  )
}
// Staging references never writes the files into a project. Only the
// selected frames, resized images and measured patches enter the fit.
function guided() {
  const slots = [
    ['Front portrait', 'Look straight ahead. Keep your expression neutral.'],
    ['Left three-quarter', 'Turn a little to show the left cheek and jaw.'],
    ['Right three-quarter', 'Show the other cheek under the same lighting.'],
    ['Standing front', 'Include the shoulders, hips, knees and ankles.'],
    ['Standing back', 'Show the full silhouette with arms slightly apart.'],
    ['Extra view', 'Add another angle or a sharper portrait.'],
  ]
  const picked = new Map()
  const urls = new Set()
  dialog.addEventListener(
    'close',
    () => {
      for (const url of urls) URL.revokeObjectURL(url)
    },
    { once: true },
  )
  const render = () => {
    popup(
      'Guided photo set',
      hint(
        'Start with a front portrait. Each extra view is optional. Use photos you own or have permission to use.',
      ) +
        '<div class="guided">' +
        slots
          .map(([name, desc], i) => {
            const item = picked.get(i)
            return (
              '<div><button class="guide" ' +
              bind(() =>
                file('image/*', (f) => {
                  const url = URL.createObjectURL(f)
                  urls.add(url)
                  picked.set(i, { file: f, url })
                  render()
                }),
              ) +
              '>' +
              (item ? '<img alt="" src="' + esc(item.url) + '">' : I('ImagePlus', 20)) +
              '<span>' +
              esc(name) +
              '<small>' +
              esc(desc) +
              '</small></span></button>' +
              (item
                ? icon('X', 'Remove ' + name, () => {
                    picked.delete(i)
                    render()
                  })
                : '') +
              '</div>'
            )
          })
          .join('') +
        '</div>' +
        hint(
          'The studio combines visible landmarks and color. Hidden regions use the starter mesh. A rear view can contribute body measurements only.',
        ) +
        range('Blend strength', photoStrength, 0, 1, 0.01, (v) => (photoStrength = v)) +
        row(
          btn('Video frames', () => file('video/*', loadVideo), 'Film'),
          btn(
            'Fit selected views (' + picked.size + ')',
            async () => {
              if (!picked.size) return
              const files = [...picked].sort(([a], [b]) => a - b).map(([, v]) => v.file)
              close()
              return generate(files)
            },
            'Check',
            'primary grow',
          ),
        ),
    )
  }
  function loadVideo(f) {
    const url = URL.createObjectURL(f)
    urls.add(url)
    popup(
      'Select video frames',
      '<video id="sourceVideo" controls muted playsinline preload="auto"></video>' +
        hint('Pause on a clear frame and add it to the set. Only the selected frames will be kept.') +
        row(
          btn('Back to set', render, 'ChevronLeft'),
          btn(
            'Add current frame',
            () => {
              const i = slots.findIndex((_, k) => !picked.has(k))
              if (i < 0) return
              const c = snapshot(video)
              picked.set(i, { file: c, url: snapshot(c, 240).toDataURL('image/webp') })
              $('#frameCount').textContent = picked.size + ' of 6 frames selected'
              if (picked.size === 6) render()
            },
            'Plus',
            'primary grow',
          ),
        ) +
        '<small id="frameCount">' +
        picked.size +
        ' of 6 frames selected</small>',
    )
    const video = $('#sourceVideo')
    video.src = url
  }
  render()
}
function dropzone() {
  const el = $('#drop')
  el.ondragover = (e) => {
    e.preventDefault()
    el.classList.add('over')
  }
  el.ondragleave = () => el.classList.remove('over')
  el.ondrop = (e) => {
    e.preventDefault()
    el.classList.remove('over')
    generate([...e.dataTransfer.files]).catch(fail)
  }
}
async function usePreset(i) {
  remember()
  let a = actor(i)
  for (let k of [
    'position',
    'keys',
    'blocks',
    'custom',
    'mix',
    'clip',
    'hand',
    'pose',
    'autoProfile',
    'autoMods',
  ])
    a[k] = A[k]
  P.actors[P.active] = A = a
  ref = 0
  panel()
  overlays()
  await refit(true)
  changed()
}
async function randomize() {
  await usePreset(Math.floor(Math.random() * 8))
  for (let s of sliders.filter((s) => ['nose', 'head', 'chin', 'mouth'].includes(s.group) && s.minus))
    if (Math.random() < 0.21) A.morph[s.key] = (Math.random() - 0.5) * 0.72
  A.height += Math.round(Math.random() * 14 - 7)
  A.wear.Hair = hairSet[Math.floor(Math.random() * 34)].id
  await refit(true)
  renderUI()
  changed()
}
function referencePanel() {
  const f = A.photos.filter((p) => p.fit),
    b = A.photos.filter((p) => p.body),
    coverage = f.filter((p) => Math.abs(p.fit.yaw) < 0.2).length
  return (
    hr +
    spread(
      '<h3>References</h3>',
      icon('Trash2', 'Remove original photos', () =>
        confirmIt(
          'Remove references',
          'Removes references and projection patches from the current project. Your fitted shape remains. Earlier saves and exported copies are separate.',
          () => {
            A.photos = []
            delete A.photoBase
            history.length = future.length = 0
            refit()
            changed()
            overlays()
            panel()
          },
        ),
      ),
    ) +
    '<div class="cards compact">' +
    A.photos
      .map((p, i) =>
        card(
          p.fit && p.body ? 'Face + body' : p.fit ? 'Face' : p.body ? 'Body' : 'Unfitted',
          '',
          () => {
            ref = i
            refMode = 'Side'
            panel()
            overlays()
          },
          i === ref,
          p.src,
        ),
      )
      .join('') +
    '</div>' +
    hint(
      (coverage ? 'Front face measured. ' : f.length ? 'Angled face measured. ' : 'Face estimated. ') +
        (f.some((p) => Math.abs(p.fit.yaw) >= 0.2)
          ? 'Oblique view included. '
          : 'Side profile estimated. ') +
        (b.length ? 'Torso ratios measured. ' : 'Torso estimated. ') +
        (b.some((p) => p.body['measure-lowerleg-height'] != null)
          ? 'Leg ratios measured. '
          : 'Legs estimated. ') +
        'Hidden surfaces and depth are estimated.',
    ) +
    tabs(['Side', 'Overlay', 'Hidden'], refMode, (v) => {
      refMode = v
      panel()
      overlays()
    }) +
    (refMode === 'Overlay'
      ? range('Overlay opacity', refAlpha, 0, 1, 0.01, (v) => {
          refAlpha = v
          overlays()
        })
      : '') +
    (f.length ? slider('Projected color', A, 'projection', 0.46, 0, 1, 0.01, true) : '') +
    line(
      ...['Front', '¾', 'Side', 'Rear'].map((n, i) =>
        B('', n, () => frame(focus, [0, 0.75, pi / 2, pi][i]), 'solid tiny'),
      ),
    ) +
    hr
  )
}
async function generate(files) {
  if (!files.length) return
  if (files.length > 10) {
    popup(
      'Split the batch',
      hint(
        'Choose up to ten images per batch. Add additional views to the same character after the first fit.',
      ),
    )
    return
  }
  if (photoStrength <= 0) {
    popup('Photo fitting', hint('Increase blend strength in Photo fitting options to fit these images.'))
    return
  }
  const a = structuredClone(A)
  popup(
    'Fitting references',
    '<p data-report>Preparing images…</p>' +
      hint('Originals stay in this project on your device. The fit is approximate.'),
  )
  try {
    const progress = $('[data-report]')
    const selectedActor = A
    const result = await fitPhotos(
      files,
      a,
      (msg) => {
        progress.textContent = msg
      },
      photoStrength,
    )
    if (!dialog.open || !progress.isConnected || A !== selectedActor) return
    remember()
    P.actors[P.active] = A = a
    ref = a.photos.length - 1
    refMode = 'Side'
    await refit()
    close()
    frame(result.faces ? 'Face' : 'Full body', 0)
    go(1, result.faces ? 'Face' : 'Body')
    changed()
    toast(
      result.faces +
        ' face view' +
        (result.faces === 1 ? '' : 's') +
        ' · ' +
        result.bodies +
        ' body view' +
        (result.bodies === 1 ? '' : 's') +
        (result.missing ? ' · ' + result.missing + ' unmatched' : ''),
    )
  } catch (e) {
    releaseVision()
    fail(e)
  }
}
function groupSliders(groups) {
  const names = {
    horiz: 'width',
    vert: 'height',
    trans: 'position',
    scale: 'size',
    measure: '',
    circ: 'circumference',
    dist: 'span',
    prognathism: 'projection',
    lowerarm: 'forearm',
    upperleg: 'thigh',
    upperarm: 'upper arm',
    lowerleg: 'calf',
  }
  return groups
    .map(([g, display], i) => {
      const controls = sliders.filter((s) => s.group === g && !(sym && s.key.startsWith('r-')))
      if (!controls.length) return ''
      return details(
        display,
        controls
          .map((s) => {
            let k = s.key,
              parts = k.split('-')
            if (sym && parts[0] === 'l') parts.shift()
            let txt = parts
              .map((v) => names[v] ?? (v === 'l' ? 'left' : v === 'r' ? 'right' : v))
              .join(' ')
              .trim()
            return range(title(txt), A.morph[k] || 0, s.minus ? -1 : 0, 1, 0.01, (v) => {
              remember(true)
              A.morph[k] = v
              if (sym && k.startsWith('l-')) A.morph['r-' + k.slice(2)] = v
              queueFit()
            })
          })
          .join(''),
        i === 0,
      )
    })
    .join('')
}
const tones = [
  'young_caucasian_female2',
  'young_caucasian_female',
  'young_asian_female',
  'young_african_female',
  'young_caucasian_male2',
  'young_caucasian_male',
  'young_asian_male',
  'young_african_male',
  'middleage_caucasian_female',
  'middleage_caucasian_male',
  'old_caucasian_female',
  'old_caucasian_male',
]
function ageAt(n) {
  A.age = n
  A.height = Math.round(
    n <= 10
      ? 61 + (n - 1) * 7.45
      : n < 21
        ? 128 + ((n - 10) * (40 + 13 * A.sex)) / 11
        : 168 + 13 * A.sex - Math.max(n - 59, 0) * 0.11,
  )
  A.groom.grey = clamp((n - 44) / 45)
  if (n >= 44)
    A.skin = (n >= 67 ? 'old' : 'middleage') + '_caucasian_' + (A.sex > 0.5 ? 'male' : 'female')
  else if (A.skin.match(/^(old|middleage)/))
    A.skin = 'young_caucasian_' + (A.sex > 0.5 ? 'male2' : 'female2')
}
function customPanel() {
  let top = tab(['Body', 'Face', 'Skin', 'Eyes'])
  if (A.photos.length) top += details('Compare references', referencePanel())
  if (sub[1] === 'Body') {
    return (
      top +
      spread(
        '<h3>Proportions</h3>',
        icon('RotateCcw', 'Reset proportions', () => {
          remember()
          Object.assign(A, { mass: 0, power: 0, morph: {}, height: actor(A.preset).height })
          queueFit(true)
          panel()
        }),
      ) +
      range(
        'Age',
        A.age,
        1,
        90,
        1,
        (v) => {
          remember(true)
          ageAt(v)
          queueFit(true)
          let h = $('#ht')
          if (h) h.value = A.height
        },
        ' yr',
      ) +
      `<label class="field">Height in cm<input type="number" id="ht" value="${A.height}" min="55" max="230" ${bind(
        (e) => {
          remember()
          A.height = clamp(+e.target.value, 55, 230)
          queueFit(true)
        },
        'change',
      )}></label>` +
      slider('Base build', A, 'sex', 0, 0, 1, 0.01, true) +
      slider('Body mass', A, 'mass', 0, -0.78, 0.78, 0.01, true) +
      slider('Muscle definition', A, 'power', 0, -0.72, 0.72, 0.01, true) +
      btn(
        simulation ? 'Stop age preview' : 'Preview age progression',
        () => {
          if (simulation) {
            simulation = null
            panel()
            return
          }
          remember()
          simulation = { next: 0, age: 3 }
          frame('Full body', 0)
          panel()
        },
        'Timer',
        'wide solid',
      ) +
      hint(
        'Ages under 16 use a fixed everyday outfit. Age changes load separate base shapes and adjust stature.',
      ) +
      details(
        'Target measurements',
        Object.entries({
          chest: ['bust-circ', 0.53],
          waist: ['waist-circ', 0.43],
          hips: ['hips-circ', 0.56],
          inseam: ['upperleg-height', 0.44],
        })
          .map(([k, [key, ratio]]) =>
            num(
              title(k) + ' · cm',
              A[k] || Math.round(A.height * ratio),
              (v) => {
                remember()
                A[k] = v
                A.morph['measure-' + key] = clamp((v - A.height * ratio) / (A.height * 0.15), -1, 1)
                queueFit()
              },
              15,
              195,
              1,
            ),
          )
          .join('') + hint('Approximate garment targets. Check actual fit visually.'),
      ) +
      groupSliders([
        ['torso', 'Torso'],
        ['neck', 'Neck'],
        ['arms', 'Arms'],
        ['hands', 'Hands'],
        ['legs', 'Legs'],
        ['feet', 'Feet'],
        ['hip', 'Hips'],
        ['stomach', 'Abdomen'],
        ['pelvis', 'Pelvis'],
      ])
    )
  }
  if (sub[1] === 'Face')
    return (
      top +
      B(
        'Move',
        tool === 'Sculpt' ? 'Leave direct sculpt' : 'Sculpt in viewport',
        () => {
          if (tool !== 'Sculpt') frame('Face', 0)
          setTool(tool === 'Sculpt' ? 'Orbit' : 'Sculpt')
          panel()
        },
        'solid wide',
        'Sculpt face',
        tool === 'Sculpt',
      ) +
      (tool === 'Sculpt'
        ? hint(
            'Drag the forehead, cheeks, chin, nose or mouth left and right to set width. Drag vertically to change height.',
          )
        : '') +
      ck('Mirror left and right', sym, (v) => {
        sym = v
        panel()
      }) +
      groupSliders([
        ['head', 'Head shape'],
        ['forehead', 'Forehead'],
        ['cheek', 'Cheeks'],
        ['chin', 'Jaw & chin'],
        ['nose', 'Nose'],
        ['mouth', 'Mouth & lips'],
        ['eyebrows', 'Eyebrows'],
        ['eyes', 'Eyes'],
        ['ears', 'Ears'],
      ])
    )
  if (sub[1] === 'Skin')
    return (
      top +
      sel('Surface', tones.map(title), title(A.skin), (_, i) => {
        remember()
        A.skin = tones[i]
        queueFit()
      }) +
      color('Skin tint', A.tone, (v) => edit(A, 'tone', v, true)) +
      slider('Roughness', A, 'rough', 0.6, 0.18, 1, 0.01, true) +
      slider('Microtexture', A, 'detail', 0, 0, 1, 0.01, true) +
      slider('Freckles', A, 'freckles', 0, 0, 1, 0.01, true) +
      slider('Blush', A, 'blush', 0, 0, 1, 0.01, true) +
      color('Lip tint', A.lip, (v) => edit(A, 'lip', v, true)) +
      slider('Lip intensity', A, 'lipStrength', 0, 0, 1, 0.01, true) +
      hr +
      B(
        'Brush',
        tool === 'Paint' ? 'Finish painting' : 'Paint on skin',
        () => {
          setTool(tool === 'Paint' ? 'Orbit' : 'Paint')
          panel()
        },
        'solid wide',
      ) +
      color('Brush color', paint, (v) => (paint = v)) +
      range('Radius', radius, 1, 38, 1, (v) => (radius = v), ' px') +
      range('Opacity', strength, 0.05, 1, 0.01, (v) => (strength = v)) +
      btn(
        'Clear paint',
        () => {
          remember()
          A.marks = []
          queueFit()
        },
        'RotateCcw',
      )
    )
  return (
    top +
    sel('Iris', ['green', 'blue', 'grey', 'brown', 'brownlight', 'bluegreen', 'ice'], A.eyes, (v) =>
      edit(A, 'eyes', v, true),
    ) +
    sel('Gaze', ['Natural', 'Manual', 'Camera'], A.gaze, (v) => {
      edit(A, 'gaze', v)
      panel()
    }) +
    (A.gaze === 'Manual'
      ? slider('Horizontal', A, 'lookX', 0, -1, 1) + slider('Vertical', A, 'lookY', 0, -1, 1)
      : '') +
    slider('Blink rate', A, 'blink', 1, 0, 2) +
    faceList('eye') +
    groupSliders([
      ['eyes', 'Eye sculpt'],
      ['eyebrows', 'Brow position'],
    ])
  )
}
const cards = (content) => '<div class="cards compact">' + content + '</div>'
function searchList(items) {
  search = search || ''
  return (
    srch(
      search,
      (v) => {
        search = v
        for (let bt of $$('#grid button')) bt.hidden = !bt.title.toLowerCase().includes(v.toLowerCase())
      },
      'Find a style',
    ) +
    '<div id="grid">' +
    cards(items) +
    '</div>'
  )
}
function equip(slot, id) {
  remember()
  A.wear[slot] = id
  if (slot === 'Top' || slot === 'Bottom') A.wear.Outfit = ''
  if (slot === 'Outfit' && !id) {
    A.wear.Top ||= 'toigo_fisherman_sweater'
    A.wear.Bottom ||= 'cortu_cargo_pants'
  }
  panel()
  queueFit()
}
function wardrobeGrid(slot) {
  const optional = !['Top', 'Bottom', 'Shoes'].includes(slot)
  return searchList(
    (optional
      ? card(slot === 'Outfit' ? 'Separates' : 'None', '', () => equip(slot, ''), !A.wear[slot])
      : '') +
      items
        .filter(([, c]) => c === slot)
        .map(([id]) => card(label(id), id, () => equip(slot, id), A.wear[slot] === id))
        .join(''),
  )
}
function hairPanel() {
  const g = A.groom
  let top = tab(['Styles', 'Groom', 'Beard', 'Brows'])
  if (sub[2] === 'Styles')
    return (
      top +
      spread('<h3>Hairstyles</h3>', '<span class="pill">' + hairSet.length + ' presets</span>') +
      searchList(
        hairSet
          .map(({ id, name, volume, length, curl }) =>
            card(
              name,
              id,
              () => {
                remember()
                A.wear.Hair = id
                Object.assign(g, { volume: volume || 1, length: length || 1, curl: curl || 0 })
                A.style = name
                queueFit()
                panel()
              },
              A.wear.Hair === id && (A.style || label(id)) === name,
            ),
          )
          .join(''),
      )
    )
  if (sub[2] === 'Brows')
    return (
      top +
      color('Brow tint', A.colors.Brows || '#9c8075', (v) => edit(A.colors, 'Brows', v, true)) +
      wardrobeGrid('Brows') +
      labelled('Lashes') +
      cards(
        items
          .filter(([, c]) => c === 'Lashes')
          .map(([id]) => card(label(id), id, () => equip('Lashes', id), A.wear.Lashes === id))
          .join(''),
      )
    )
  if (sub[2] === 'Beard')
    return (
      top +
      color('Beard tint', A.colors.Beard || '#9c8075', (v) => edit(A.colors, 'Beard', v, true)) +
      slider('Beard length', g, 'beardLength', 0, -0.2, 1, 0.02, true) +
      slider('Beard width', g, 'beardWidth', 0, -0.2, 1, 0.02, true) +
      wardrobeGrid('Beard')
    )
  return (
    top +
    color('Hair tint', g.tint, (v) => edit(g, 'tint', v, true)) +
    color('Fiber tips', g.tip, (v) => edit(g, 'tip', v, true)) +
    line(
      ...['Comb', 'Cut', 'Shape'].map((name) =>
        B(
          'Scissors',
          name,
          () => {
            setTool(tool === name ? 'Orbit' : name)
            panel()
          },
          'tiny solid',
          name,
          tool === name,
        ),
      ),
    ) +
    hint('Drag across the hair to change overall sweep, length or volume.') +
    [
      ['Length', 'length', 0.66, 1.45],
      ['Volume', 'volume', 0.92, 1.36],
      ['Curl', 'curl'],
      ['Flyaway density', 'density'],
      ['Fiber width', 'width', 0.3, 2],
      ['Frizz', 'frizz'],
      ['Sweep', 'comb', -1, 1],
      ['Gray', 'grey'],
      ['Shine', 'shine'],
      ['Wind', 'wind'],
    ]
      .map(([name, k, l = 0, h = 1]) => slider(name, g, k, 0, l, h, 0.01, true))
      .join('')
  )
}
let clothCat = 'Outfit',
  fabricSlot = 'Top'
function outfitPanel() {
  let top = tab(['Outfit', 'Customize', 'Pattern'])
  if (A.age < 16)
    return (
      top +
      hint(
        'This age template keeps the everyday outfit. Hair and face are editable in the other workspaces.',
      )
    )
  if (sub[3] === 'Outfit')
    return (
      top +
      sel(
        'Category',
        ['Outfit', 'Top', 'Bottom', 'Shoes', 'Hat', 'Glasses', 'Jewelry'],
        clothCat,
        (v) => {
          clothCat = v
          search = ''
          panel(true)
        },
      ) +
      (A.wear.Outfit && ['Top', 'Bottom'].includes(clothCat)
        ? hint('Selecting a separate piece replaces the one-piece outfit.')
        : '') +
      wardrobeGrid(clothCat)
    )
  const slots = (A.wear.Outfit ? ['Outfit'] : ['Top', 'Bottom'])
    .concat('Shoes', 'Jewelry', 'Hat', 'Glasses')
    .filter((s) => A.wear[s])
  if (!slots.includes(fabricSlot)) fabricSlot = slots[0]
  const f = A.fabric
  if (sub[3] === 'Pattern') {
    let svg = pattern(A)
      .map(
        ({ width: w, hem, height: h, slope }, i) =>
          `<g transform="translate(${i * 133 + 12},166) scale(2.92,-2.45)"><path d="M0 0 L${hem} 0 L${w} ${h} L0 ${h + slope}Z" fill="#b49cff24" stroke="#beaaff" stroke-width=".6"/><path d="M2 1 L${hem - 1} 1 L${w - 1} ${h - 1} L2 ${h + slope - 1}Z" stroke="#bca8ff" stroke-width=".4" fill="none" stroke-dasharray="1,1"/></g><text x="${i * 133 + 12}" y="187" fill="#cfc6ea" font-size="10">${i ? 'Back' : 'Front'} • ${w.toFixed(1)} cm</text>`,
      )
      .join('')
    return (
      top +
      '<h3>Shirt half panels</h3><svg id="pattern" viewBox="0 0 270 198" class="graph">' +
      svg +
      '</svg>' +
      hint(
        'GarmentCode draft with shoulder slope and matched side seams. Drag across the draft to flare the hem, or vertically for length. This is a fit guide, not a cutting pattern.',
      ) +
      slider('Hem length', f, 'hem', 1, 0.84, 1.22, 0.01, true) +
      slider('Flare', f, 'flare', 1, 1, 1.21, 0.01, true) +
      btn(
        'Save draft SVG',
        () =>
          download(
            'ANIMA-pattern.svg',
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 198">' + svg + '</svg>',
            'image/svg+xml',
          ),
        'Download',
      )
    )
  }
  return (
    top +
    sel('Piece', slots, fabricSlot, (v) => {
      fabricSlot = v
      panel()
    }) +
    color('Tint', A.colors[fabricSlot] || '#ffffff', (v) => edit(A.colors, fabricSlot, v, true)) +
    (clothSlots.includes(fabricSlot)
      ? line(
          btn(
            'Texture',
            () => file('image/*', async (f) => edit(A.decals, fabricSlot, await dataURL(f), true)),
            'ImagePlus',
          ),
          btn('Clear', () => edit(A.decals, fabricSlot, '', true), 'X'),
        )
      : '') +
    hr +
    '<h3>Outfit fit & fabric</h3>' +
    sel(
      'Material',
      ['Cotton', 'Denim', 'Silk', 'Leather', 'Wool', 'Polyester', 'Linen', 'Winter', 'Flowing'],
      f.type,
      (v) => edit(f, 'type', v, true),
    ) +
    slider('Ease', f, 'fit', 1, 1, 1.17, 0.005, true) +
    slider('Sleeve length', f, 'sleeve', 1, 0.78, 1.06, 0.01, true) +
    slider('Hem length', f, 'hem', 1, 0.84, 1.22, 0.01, true) +
    slider('Stripe spacing', f, 'stripe', 0, 0, 128, 4, true) +
    color('Stripes', f.accent, (v) => edit(f, 'accent', v, true)) +
    slider('Secondary motion', f, 'physics') +
    hint('Check the outfit while moving. Extreme adjustments may cause clipping.')
  )
}
let libGroup = 'All',
  handGroup = 'All',
  pendingScreen = false,
  clipPage = 0,
  unit = 'Seconds',
  stepCount = 16,
  speed = 0.1
function faceList(part = '') {
  return expressions
    .filter((k) => k.startsWith(part))
    .map((k) =>
      range(title(k), A.face[k] || 0, 0, 1, 0.01, (v) => {
        edit(A.face, k, v)
        if (ui === 4) {
          selected = '@' + k
          A.pose[selected] = [v]
        }
      }),
    )
    .join('')
}
function clipsHTML(onlyHands = false) {
  const all = onlyHands ? bank.filter((x) => x.group === 'Hands') : [...A.custom, ...bank]
  const arr = all.filter(
    (c) =>
      (onlyHands || libGroup === 'All' || libGroup === c.group) &&
      c.label.toLowerCase().includes(clipSearch.toLowerCase()),
  )
  const list = arr
    .map(
      (c) =>
        `<button draggable="true" data-clip="${esc(c.id)}" class="item ${(ui === 5 ? chosen === c.id : A.clip === c.id || A.hand === c.id) ? 'active' : ''}" title="${esc(c.description || c.group + ' · ' + c.label)}" ${bind(() => chooseClip(c.id))}>${I(c.group === 'Hands' ? 'Hand' : c.group === 'Face' ? 'Drama' : 'Play', 13)}<span class="txt">${esc(c.label)}</span><span class="duration">${c.duration.toFixed(1)}s</span></button>`,
    )
    .join('')
  return (
    spread('<h3>Motion library</h3>', '<span class="pill">' + arr.length + '</span>') +
    list +
    (list ? '' : hint('No matching clips.'))
  )
}
function clipControls(onlyHands = false) {
  return (
    (onlyHands
      ? ''
      : sel(
          'Collection',
          [
            'All',
            'Studio',
            'Everyday',
            'Social',
            'Travel',
            'Dance',
            'Sport',
            'Acrobatics',
            'Face',
            'Hands',
            'Custom',
          ],
          libGroup,
          (v) => {
            libGroup = v
            clipSearch = ''
            panel()
          },
        )) +
    srch(
      clipSearch,
      (v) => {
        clipSearch = v
        into('#clips', clipsHTML(onlyHands))
        draggableClips()
      },
      'Search motions',
    ) +
    '<div id="clips">' +
    clipsHTML(onlyHands) +
    '</div>'
  )
}
async function chooseClip(id) {
  if (ui === 5) {
    chosen = id
    lane = defaultLane(id, A.side)
    panel()
    toast('Click a track or add at the playhead.')
    return
  }
  remember()
  setMode('preview')
  if (id.startsWith('hc')) A.hand = id
  else A.clip = id
  if (!id.startsWith('hc')) {
    A.pose = {}
    if (id.startsWith('e:')) frame('Face', 0)
    else frame('Full body', 0.1)
  }
  await prepare(A)
  t = 0
  play(true)
  panel()
  status()
}
function keyName(s) {
  return s === '$' ? 'Root position' : title(s.replace('@', ''))
}
const easing = ['Smooth', 'Linear', 'Step', 'Ease in', 'Ease out', 'Bezier']
function poseControls() {
  const names = ['$', ...H.names, ...expressions.map((k) => '@' + k)]
  let v = A.pose[selected] || keyAt(A.keys[selected], t) || capturePose(H)[selected] || [0, 0, 0]
  v = v.slice()
  if (selected.startsWith('@')) v = [v[0] || 0]
  const fac = selected.startsWith('@'),
    root = selected === '$'
  return (
    sel('Control', names.map(keyName), keyName(selected), (_, i) => {
      selected = names[i]
      selKey = 0
      curveAxis = 0
      panel()
      timeline()
    }) +
    v
      .map((n, i) =>
        range(
          fac ? 'Weight' : (root ? 'Move ' : 'Rotate ') + 'XYZ'[i],
          fac || root ? n : Math.round((n * 180) / pi),
          fac ? 0 : root ? -5 : -180,
          fac ? 1 : root ? 5 : 180,
          fac || root ? 0.01 : 1,
          (x) => {
            playing = false
            audio.pause()
            remember(true)
            v[i] = fac || root ? x : (x * pi) / 180
            A.pose[selected] = v.slice()
            curveAxis = i
            draw(0)
            graph()
          },
          root ? ' m' : fac ? '' : '°',
        ),
      )
      .join('') +
    row(
      btn('Key control', () => keyPose(false), 'DiamondPlus', 'primary grow'),
      btn('Key pose', () => keyPose(true), 'Diamond'),
    ) +
    line(
      btn(
        'Reset control',
        () => {
          remember()
          delete A.pose[selected]
          panel()
        },
        'RotateCcw',
        'solid tiny',
      ),
      btn(
        'Reset pose',
        () => {
          remember()
          A.pose = {}
          panel()
        },
        'RotateCcw',
        'solid tiny',
      ),
    ) +
    sel('Interpolation', easing, A.keys[selected]?.[selKey]?.ease || P.easing, (v) => {
      remember()
      P.easing = v
      let k = A.keys[selected]?.[selKey]
      if (k) k.ease = v
      panel()
    }) +
    ((A.keys[selected]?.[selKey]?.ease || P.easing) === 'Bezier'
      ? range('Outgoing tangent', A.keys[selected]?.[selKey]?.out ?? 0.1, -1, 2, 0.01, (v) => {
          if (A.keys[selected]?.[selKey]) {
            edit(A.keys[selected][selKey], 'out', v)
            graph()
          }
        }) +
        range('Incoming tangent', A.keys[selected]?.[selKey + 1]?.in ?? 0.9, -1, 2, 0.01, (v) => {
          if (A.keys[selected]?.[selKey + 1]) {
            edit(A.keys[selected][selKey + 1], 'in', v)
            graph()
          }
        })
      : '') +
    tabs(fac ? ['Weight'] : ['X', 'Y', 'Z'], fac ? 'Weight' : 'XYZ'[curveAxis], (v) => {
      curveAxis = Math.max(0, 'XYZ'.indexOf(v))
      panel()
    }) +
    '<canvas class="graph" id="curve" width="560" height="192"></canvas>' +
    hint(
      'Drag a curve point vertically to change its value. Enable Pose and drag a wrist or ankle to bend the limb. Alt-drag to rotate that joint.',
    ) +
    row(
      B(
        'Move3d',
        'Pose',
        () => {
          setTool(tool === 'Pose' ? 'Orbit' : 'Pose')
          if (!showRig) {
            showRig = true
            setRig()
          }
          panel()
        },
        'solid grow',
        'Drag joints',
        tool === 'Pose',
      ),
      btn('Save clip', saveKeys, 'Save'),
    ) +
    (A.editTake && A.custom.some((c) => c.id === A.editTake)
      ? btn('Apply to sequence', applyTake, 'Check', 'primary wide')
      : '') +
    btn(
      'Clear key tracks',
      () => {
        remember()
        A.keys = {}
        A.pose = {}
        timeline()
        panel()
      },
      'Trash2',
      'solid wide',
    )
  )
}
function keyPose(all) {
  remember()
  playing = false
  let pose = { ...capturePose(H), ...A.pose }
  if (!all) {
    const keys = [selected]
    if (/(Hand|Foot)$/.test(selected)) {
      const mid = H.bones[selected].parent
      for (const n of [mid.name, mid.parent.name]) if (A.pose[n]) keys.push(n)
    }
    pose = Object.fromEntries(keys.map((n) => [n, pose[n] || [0, 0, 0]]))
  }
  for (let [k, v] of Object.entries(pose)) {
    setKey((A.keys[k] ??= []), t, v, P.easing)
    delete A.pose[k]
  }
  selKey = A.keys[selected]?.findIndex((k) => Math.abs(k.t - t) < 0.002) ?? 0
  P.seconds = Math.max(P.seconds, t)
  transport()
  panel()
  timeline()
  toast(all ? 'Pose keyed' : 'Keyframe added')
}
function newClip(name, keys, duration) {
  const c = {
    id: 'take' + Date.now(),
    group: 'Custom',
    label: name,
    duration: Math.max(0.1, duration),
    keys: structuredClone(keys),
  }
  A.custom.unshift(c)
  return c
}
function saveKeys() {
  if (!Object.keys(A.keys).length) return toast('Set a key first.')
  ask('Clip name', 'My motion', (name) => {
    remember()
    newClip(name, A.keys, P.seconds)
    toast('Saved in Custom motions')
    libGroup = 'Custom'
    go(4, 'Clips')
  })
}
function animationPanel() {
  let top = tab(['Clips', 'Pose', 'Face', 'Hands', 'Capture'])
  if (sub[4] === 'Pose') return top + poseControls()
  if (sub[4] === 'Face')
    return (
      top +
      sel(
        'Expression',
        ['Natural', ...Object.keys(expressionsList).filter((k) => !k.startsWith('Look'))],
        A.expr,
        (v) => {
          remember()
          A.expr = v
          A.expression = v === 'Natural' ? 0 : 0.8
          for (const k of Object.keys(A.pose)) if (k.startsWith('@')) delete A.pose[k]
          frame('Face', 0)
          panel()
        },
      ) +
      slider('Intensity', A, 'expression') +
      btn(
        'Key expression',
        () => {
          remember()
          play(false)
          const pose = { ...capturePose(H), ...A.pose }
          for (const [name, v] of Object.entries(pose))
            if (name.startsWith('@')) {
              setKey((A.keys[name] ??= []), t, v, P.easing)
              delete A.pose[name]
            }
          selected = '@jawOpen'
          timeline()
          toast('Expression keyed')
        },
        'DiamondPlus',
        'wide solid',
      ) +
      labelled('52 face channels') +
      faceList()
    )
  if (sub[4] === 'Hands')
    return (
      top +
      tabs(sides, A.side, (v) => {
        A.side = v
        frame(v + ' hand', 0)
        panel()
        changed()
      }) +
      row(
        btn('Close-up', () => frame(A.side + ' hand', 0), 'Focus'),
        btn(
          'Clear layer',
          () => {
            remember()
            A.hand = ''
            panel()
          },
          'X',
        ),
      ) +
      slider('Grip influence', A, 'grip', 1) +
      sel(
        'Finger joint',
        digits.flatMap((d) => [1, 2, 3].map((j) => d + j)),
        'Index1',
        (v) => {
          selected = A.side + 'Hand' + v
          setMode('preview')
          go(4, 'Pose')
        },
      ) +
      hint('Handcraft finger clips layer over the current body movement.') +
      clipControls(true)
    )
  if (sub[4] === 'Capture') return top + capturePanel()
  return (
    top +
    row(btn('New clip', newMotion, 'Plus', 'solid grow'), btn('Audio', addAudio, 'AudioWaveform')) +
    ck('Root travel', P.root, (v) => edit(P, 'root', v)) +
    clipControls()
  )
}
function newMotion() {
  remember()
  delete A.editTake
  A.clip = 'idle'
  A.pose = {}
  A.hand = ''
  A.keys = {}
  t = 0
  playing = false
  P.seconds = 4
  setMode('preview')
  go(4, 'Pose')
}
function graph() {
  const c = $('#curve')
  if (!c) return
  const ctx = c.getContext('2d'),
    w = c.width,
    h = c.height,
    track = A.keys[selected] || [],
    axis = selected.startsWith('@') ? 0 : curveAxis
  const min = selected.startsWith('@') ? 0 : -pi,
    max = min === 0 ? 1 : pi,
    Y = (n) => 10 + (1 - (n - min) / (max - min)) * (h - 20)
  ctx.clearRect(0, 0, w, h)
  ctx.lineWidth = 1
  ctx.strokeStyle = '#3b3b49'
  for (let i = 0; i < 9; i++) {
    ctx.beginPath()
    ctx.moveTo((w * i) / 8, 0)
    ctx.lineTo((w * i) / 8, h)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.strokeStyle = '#beaaff'
  ctx.lineWidth = 3
  for (let x = 0; x < w; x++) {
    let v = keyAt(track, (x / w) * P.seconds)
    let y = Y(v?.[axis] || 0)
    if (x === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
  track.forEach((k, i) => {
    ctx.fillStyle = i === selKey ? 'white' : '#beaaff'
    ctx.beginPath()
    ctx.arc((w * k.t) / P.seconds, Y(k.v[axis] || 0), 7, 0, pi * 2)
    ctx.fill()
  })
  c.onpointerdown = (e) => {
    if (!track.length) return
    let b = c.getBoundingClientRect(),
      time = ((e.clientX - b.left) / b.width) * P.seconds
    let i = track.findIndex((k) => Math.abs(k.t - time) < P.seconds * 0.06)
    if (i < 0) return
    selKey = i
    remember()
    c.setPointerCapture(e.pointerId)
    c.onpointermove = (ev) => {
      track[i].v[axis] = mix(max, min, clamp((((ev.clientY - b.top) / b.height) * h - 10) / (h - 20)))
      graph()
    }
    c.onpointerup = () => {
      c.onpointermove = null
      seek(track[i].t)
      panel()
    }
  }
}
function afterMotionPanel() {
  graph()
  draggableClips()
}
function draggableClips() {
  for (let bt of $$('[data-clip]'))
    bt.ondragstart = (e) => e.dataTransfer.setData('text/anima', bt.dataset.clip)
}
function sequencePanel() {
  const top = tab(['Clips', 'Steps', 'Mixer', 'Patterns'])
  let b = A.blocks[selBlock]
  const h = sel('Lane', channels, lane, (v) => {
    lane = v
    panel()
  })
  if (sub[5] === 'Mixer') {
    const m = (A.mix[lane] ??= {})
    return (
      top +
      h +
      ck('Mute', m.mute, (v) => {
        edit(m, 'mute', v)
        syncAudio()
        timeline()
      }) +
      ck('Solo', m.solo, (v) => {
        edit(m, 'solo', v)
        timeline()
      }) +
      slider('Influence', m, 'weight', 1) +
      slider('Speed', m, 'speed', 1, 0.2, 3, 0.05) +
      num('Priority', m.priority || 0, (v) => edit(m, 'priority', v), -10, 10, 1) +
      btn(
        'Key influence',
        () => {
          remember()
          setKey((m.keys ??= []), t, [m.weight ?? 1], 'Smooth')
          toast('Influence automation added')
        },
        'DiamondPlus',
        'wide solid',
      ) +
      btn(
        'Clear automation',
        () => {
          remember()
          m.keys = []
        },
        'Trash2',
        'wide',
      ) +
      hr +
      hint(
        'Solo isolates a channel. Higher priorities are evaluated last. Keys on a control override the playlist.',
      )
    )
  }
  if (sub[5] === 'Steps') {
    return (
      top +
      sel(
        'Action',
        bank.slice(0, 30).map((c) => c.label),
        findClip(A, chosen).label,
        (_, i) => {
          chosen = bank[i].id
          panel()
        },
      ) +
      h +
      num(
        'Tempo · BPM',
        P.bpm,
        (v) => {
          edit(P, 'bpm', v)
          timeline()
          panel()
        },
        30,
        280,
        1,
      ) +
      sel('Step count', [8, 16, 32, 64, 128], stepCount, (v) => {
        stepCount = +v
        panel()
      }) +
      '<div class="steps">' +
      Array.from({ length: stepCount }, (_, i) => {
        let time = (15 * i) / P.bpm,
          idx = A.blocks.findIndex((k) => k.lane === lane && Math.abs(k.t - time) < 0.001)
        return B(
          '',
          String(i + 1),
          () => {
            if (idx >= 0) {
              remember()
              A.blocks.splice(idx, 1)
              timeline()
              panel()
            } else addBlock(chosen, lane, time, 15 / P.bpm, false)
          },
          '',
          time.toFixed(2) + 's',
          idx >= 0,
        )
      }).join('') +
      '</div>' +
      hint('Each step is a sixteenth note. Choose any library clip first, then tap the grid to place it.')
    )
  }
  if (sub[5] === 'Patterns')
    return (
      top +
      btn(
        'Save playlist as pattern',
        () => {
          if (!A.blocks.length) return toast('Add a block first')
          ask('Pattern name', 'Pattern ' + (P.patterns.length + 1), (name) => {
            remember()
            P.patterns.push({ name, blocks: structuredClone(A.blocks) })
            panel()
          })
        },
        'Plus',
        'wide solid',
      ) +
      P.patterns
        .map((k, i) =>
          row(
            btn(
              k.name,
              async () => {
                remember()
                A.blocks.push(...k.blocks.map((b) => ({ ...b, t: b.t + t })))
                await prepare(A)
                fitLength()
                timeline()
                panel()
              },
              'Plus',
              'solid grow',
            ),
            icon('Trash2', 'Delete pattern', () => {
              remember()
              P.patterns.splice(i, 1)
              panel()
            }),
          ),
        )
        .join('') +
      hr +
      btn('Load example performance', loadExample, 'Sparkles', 'wide soft') +
      btn(
        'Clear playlist',
        () => {
          remember()
          A.blocks = []
          selBlock = -1
          timeline()
          panel()
        },
        'Trash2',
        'wide',
      )
    )
  if (b) {
    return (
      top +
      spread(
        '<h2 class="ell">' + esc(findClip(A, b.id).label) + '</h2>',
        icon('X', 'Close block', () => {
          selBlock = -1
          panel()
        }),
      ) +
      sel('Channel', channels, b.lane, (v) => {
        edit(b, 'lane', v)
        timeline()
      }) +
      num(
        'Start · s',
        b.t,
        (v) => {
          edit(b, 't', v)
          fitLength()
          timeline()
        },
        0,
        36000,
      ) +
      num(
        'Duration · s',
        b.len,
        (v) => {
          edit(b, 'len', v)
          fitLength()
          timeline()
        },
        0.03,
        36000,
      ) +
      num('Source offset · s', b.offset || 0, (v) => edit(b, 'offset', v), 0, 36000) +
      slider('Speed', b, 'speed', 1, 0.1, 4, 0.05) +
      slider('Weight', b, 'weight', 1) +
      slider('Fade in / out', b, 'fade', 0.1, 0, 2, 0.01) +
      ck('Repeat', b.loop, (v) => edit(b, 'loop', v)) +
      ck('Reverse', b.reverse, (v) => edit(b, 'reverse', v)) +
      ck('Additive blend', b.add, (v) => edit(b, 'add', v)) +
      row(
        btn('Split', splitBlock, 'Split', 'solid grow'),
        icon('Copy', 'Copy', copySelected),
        icon('Clipboard', 'Duplicate', () => {
          copySelected()
          pasteSelected(b.t + b.len)
        }),
        icon('Trash2', 'Delete block', deleteSelected),
      ) +
      (findClip(A, b.id).keys
        ? btn('Edit source keys', () => openTake(findClip(A, b.id)), 'Diamond', 'solid wide')
        : '')
    )
  }
  return (
    top +
    (A.blocks.length ? '' : btn('Try example sequence', loadExample, 'Sparkles', 'soft wide')) +
    h +
    spread(
      '<h3 class="ell">' + esc(findClip(A, chosen).label) + '</h3>',
      btn('Add at playhead', () => addBlock(chosen, lane, t), 'Plus', 'primary tiny'),
    ) +
    hr +
    clipControls()
  )
}
async function loadExample() {
  remember()
  A.blocks = []
  selBlock = -1
  for (let [id, t, len] of [
    ['Walk', 0, 3],
    ['Wave', 0.65, 2.1],
    ['e:Smile', 1, 2],
    ['Look around', 3, 2],
    ['Explain', 5, 3],
    ['e:Talk', 5, 3],
    ['hcPoint', 5.6, 1.8],
  ])
    A.blocks.push({
      id,
      t,
      len,
      lane: defaultLane(id, A.side),
      fade: 0.3,
      loop: true,
      speed: 1,
      weight: 1,
    })
  P.seconds = 8
  await prepare(A)
  t = 0
  sub[5] = 'Clips'
  setMode('sequence')
  play(true)
  timeline()
  panel()
}
function fitLength() {
  P.seconds = Math.max(P.seconds, ...A.blocks.map((b) => b.t + b.len))
  transport()
}
async function addBlock(id, l, at, len, select = true) {
  if (l === 'Camera' || l === 'Light') return addCamera(at)
  if (l === 'Audio') return addAudio()
  remember()
  A.blocks.push({
    id,
    lane: l,
    t: at,
    len: len ?? findClip(A, id).duration,
    fade: 0.08,
    loop: true,
    speed: 1,
    weight: 1,
  })
  fitLength()
  selBlock = select ? A.blocks.length - 1 : -1
  await prepare(A)
  timeline()
  panel()
}
function snapTime(s) {
  let step = +P.snap || 1 / 30
  return Math.max(0, Math.round(s / step) * step)
}
function splitBlock() {
  const b = A.blocks[selBlock]
  if (!b || t <= b.t + 0.01 || t >= b.t + b.len - 0.01)
    return toast('Move the playhead inside a selected block.')
  remember()
  let d = t - b.t
  A.blocks.push({ ...b, t, offset: (b.offset || 0) + d * b.speed, len: b.len - d })
  b.len = d
  timeline()
  panel()
}
function copySelected() {
  const data = ui === 5 ? A.blocks[selBlock] : A.keys[selected]?.[selKey]
  if (data) {
    clipboard = structuredClone(data)
    toast('Copied')
  }
}
function pasteSelected(at = t) {
  if (!clipboard) return
  if (ui === 5 && clipboard.lane) {
    remember()
    A.blocks.push({ ...clipboard, t: at })
    selBlock = A.blocks.length - 1
    fitLength()
    prepare(A).catch(fail)
  } else if (ui === 4 && clipboard.v) {
    remember()
    setKey((A.keys[selected] ??= []), at, clipboard.v, P.easing)
  }
  timeline()
  panel()
}
function deleteSelected() {
  if (ui === 5 && selBlock >= 0) {
    remember()
    A.blocks.splice(selBlock, 1)
    selBlock = -1
  }
  if (ui === 4 && A.keys[selected]?.length) {
    remember()
    A.keys[selected].splice(selKey, 1)
    if (!A.keys[selected].length) delete A.keys[selected]
    selKey = 0
  }
  timeline()
  panel()
}
const hue = ['#aca1fc', '#76cddb', '#dfa687', '#a8cb8a', '#79b8f0', '#e986ae', '#f3bd70']
function timeline() {
  const el = $('#timeline')
  if (ui !== 5 && ui !== 4) {
    el.innerHTML = ''
    return
  }
  const seq = ui === 5,
    rows = seq
      ? [
          ...new Set([
            'Body',
            'Right arm',
            'Expression',
            ...A.blocks.map((b) => b.lane),
            lane,
            ...channels,
          ]),
        ]
      : [
          ...new Set([
            selected,
            ...Object.keys(A.keys),
            'Hips',
            'Spine2',
            'Head',
            'RightArm',
            'LeftArm',
            '$',
            '@jawOpen',
          ]),
        ]
  let top = el.querySelector('.trackview')?.scrollTop || 0,
    left = el.querySelector('.trackview')?.scrollLeft || 0
  const toolbar = `<div class="bar"><b id="frame" style="min-width:44px"></b>${icon('Copy', 'Copy selected', copySelected)}${icon('Clipboard', 'Paste at playhead', () => pasteSelected())}${seq ? icon('Split', 'Split at playhead', splitBlock) : icon('DiamondPlus', 'Key control', () => keyPose(false))}${icon('Trash2', 'Delete selected', deleteSelected)}${sep}${btn(
    'Length',
    () =>
      ask('Timeline length in seconds', String(P.seconds), (v) => {
        if (!Number.isFinite(+v)) return
        remember()
        P.seconds = clamp(+v, 0.1, 36000)
        t = 0
        timeline()
        transport()
      }),
    'Timer',
    'tiny',
  )}${B(
    'MapPin',
    'Marker',
    () => {
      remember()
      P.markers.push(t)
      timeline()
    },
    'tiny',
  )}${grow}${sel('', ['Seconds', 'Frames', 'Beats', 'Measures'], unit, (v) => {
    unit = v
    timeline()
  })}${sel('Snap', [1 / 30, 0.1, 0.25, 0.5, 60 / P.bpm], P.snap, (v) => {
    P.snap = +v
    changed()
    timeline()
  })}${icon('ZoomOut', 'Reduce track zoom', () => {
    scale = Math.max(1, scale / 1.5)
    timeline()
  })}${icon('ZoomIn', 'Increase track zoom', () => {
    scale = Math.min(60, scale * 1.5)
    timeline()
  })}</div>`
  const n = Math.max(6, Math.floor((el.clientWidth * scale) / 100)),
    step = P.seconds / n
  const markers =
    Array.from(
      { length: n },
      (_, i) =>
        `<span class="ticktime" style="left:${(i / n) * 100}%">&nbsp;${+(i * step * { Seconds: 1, Frames: 30, Beats: P.bpm / 60, Measures: P.bpm / 240 }[unit]).toFixed(unit === 'Frames' ? 0 : 2)}</span>`,
    ).join('') +
    P.markers
      .map(
        (m, i) =>
          `<span class="ticktime accent" style="left:${(m / P.seconds) * 100}%" title="Remove marker" ${bind(
            (e) => {
              e.stopPropagation()
              P.markers.splice(i, 1)
              changed()
              timeline()
            },
          )}>◆</span>`,
      )
      .join('')
  const lanes = rows
    .map((k, index) => {
      const m = A.mix[k] || {}
      let content = seq
        ? A.blocks
            .map((b, i) =>
              b.lane !== k
                ? ''
                : `<span data-block="${i}" class="block ${i === selBlock ? 'on' : ''}" style="left:${(b.t / P.seconds) * 100}%;width:${(b.len / P.seconds) * 100}%;background:${hue[index % 7]};opacity:${m.mute ? 0.4 : 1}">${esc(findClip(A, b.id).label)}<i></i></span>`,
            )
            .join('')
        : (A.keys[k] || [])
            .map(
              (v, i) =>
                `<span data-key="${i}" class="key ${k === selected && i === selKey ? 'on' : ''}" style="left:${(v.t / P.seconds) * 100}%"></span>`,
            )
            .join('')
      if (k === 'Audio' && P.audio) content += waveHTML()
      if (k === 'Camera' || k === 'Light')
        content += P.cameras
          .map((c) => `<span class="key" style="left:${(c.t / P.seconds) * 100}%"></span>`)
          .join('')
      return `<div class="track"><div class="channel"><button class="ell grow ${(seq ? k === lane : k === selected) ? 'active' : ''}" ${bind(
        () => {
          if (seq) {
            lane = k
            sub[5] = 'Mixer'
            selBlock = -1
          } else {
            selected = k
            sub[4] = 'Pose'
            selKey = 0
          }
          panel()
          timeline()
        },
      )}>${esc(keyName(k))}</button>${
        seq
          ? ['mute', 'solo']
              .map((field, i) =>
                B(
                  '',
                  i ? 'S' : 'M',
                  () => {
                    remember()
                    ;(A.mix[k] ??= {})[field] = !m[field]
                    timeline()
                    panel()
                    syncAudio()
                  },
                  '',
                  field,
                  m[field],
                ),
              )
              .join('')
          : ''
      }</div><div class="lane" data-lane="${esc(k)}">${content}</div></div>`
    })
    .join('')
  into(
    el,
    toolbar +
      `<div class="trackview"><div class="tracks" style="width:${scale * 100}%;--step:${100 / n}%"><div class="track"><div class="channel">${seq ? 'Playlist' : 'Keyframes'} ${P.seconds.toFixed(1)}s</div><div class="lane" id="ruler">${markers}</div></div>${lanes}<div id="playhead"></div></div></div>`,
  )
  const box = $('.trackview')
  box.scrollTop = top
  box.scrollLeft = left
  const time = (e, r) => clamp((e.clientX - r.left) / r.width, 0, 1) * P.seconds
  for (const el of $$('.lane')) {
    const k = el.dataset.lane
    el.ondragover = (e) => e.preventDefault()
    el.ondrop = (e) => {
      e.preventDefault()
      const id = e.dataTransfer.getData('text/anima')
      if (id && k && seq) addBlock(id, k, snapTime(time(e, el.getBoundingClientRect()))).catch(fail)
    }
    el.onpointerdown = (e) => {
      let b = e.target.closest('.block'),
        key = e.target.closest('[data-key]'),
        r = el.getBoundingClientRect()
      if (e.target.matches('.ticktime.accent')) return
      if (!k) {
        seek(time(e, r))
        return
      }
      if (!b && !key) {
        let tt = snapTime(time(e, r))
        if (seq) addBlock(chosen, k, tt).catch(fail)
        else {
          selected = k
          sub[4] = 'Pose'
          seek(tt)
          panel()
          timeline()
        }
        return
      }
      const elem = b || key,
        index = +(b ? b.dataset.block : key.dataset.key),
        d = b ? A.blocks[index] : A.keys[k][index]
      if (!d) return
      if (b) {
        selBlock = index
        sub[5] = 'Clips'
      } else {
        selected = k
        selKey = index
        sub[4] = 'Pose'
      }
      let old = { ...d },
        resize = e.target.tagName === 'I',
        moved = false
      function move(ev) {
        if (Math.abs(ev.clientX - e.clientX) < 3 && !moved) return
        if (!moved) {
          remember()
          moved = true
        }
        let amount = ((ev.clientX - e.clientX) / r.width) * P.seconds
        if (resize) {
          d.len = Math.max(1 / 30, snapTime(old.len + amount))
          b.style.width = (d.len / P.seconds) * 100 + '%'
        } else {
          d.t = snapTime(old.t + amount)
          elem.style.left = (d.t / P.seconds) * 100 + '%'
        }
      }
      window.addEventListener('pointermove', move)
      window.addEventListener(
        'pointerup',
        () => {
          window.removeEventListener('pointermove', move)
          if (key) {
            A.keys[k].sort((a, b) => a.t - b.t)
            selKey = A.keys[k].indexOf(d)
            seek(d.t)
          } else fitLength()
          timeline()
          panel()
        },
        { once: true },
      )
    }
    el.oncontextmenu = (e) => {
      e.preventDefault()
      popup(
        'Edit selection',
        row(
          btn('Copy', () => {
            copySelected()
            close()
          }),
          btn('Duplicate', () => {
            copySelected()
            pasteSelected()
            close()
          }),
          btn('Delete', () => {
            deleteSelected()
            close()
          }),
        ),
      )
    }
  }
  syncCursor()
}
function autoPanel() {
  const active = mode === 'auto',
    m = (A.autoMods[A.autoProfile] ??= { weights: {} }),
    weights = profileWeights(A.autoProfile)
  return (
    btn(
      active ? 'Stop autopilot' : 'Start autopilot',
      () => startAuto(!active),
      active ? 'Square' : 'Play',
      'primary wide',
    ) +
    row(
      btn(rec ? 'End take' : 'Record take', toggleTake, rec ? 'CircleStop' : 'Circle', 'solid grow'),
      btn('Scene', () => stageDialog('Scene'), 'Box', 'solid grow'),
    ) +
    sel('Profile', profiles, profiles[A.autoProfile], (_, i) => {
      remember()
      A.autoProfile = i
      H.brain = null
      panel()
    }) +
    hint(
      'Activities depend on available props. Walking distance, energy, recent choices and cooldowns influence what happens next.',
    ) +
    tab(['Behavior', 'Personality', 'Cast']) +
    (sub[6] === 'Personality'
      ? Object.keys(A.traits)
          .map((k) => slider(k, A.traits, k))
          .join('')
      : sub[6] === 'Cast'
        ? castMenu() +
          btn('Add actor', addActor, 'Plus', 'wide solid') +
          slider('Stage position', A, 'position', 0, -3, 3, 0.05)
        : num('Minimum duration · s', m.min || 3, (v) => edit(m, 'min', v), 1, 300, 1) +
          num('Maximum duration · s', m.max || 9, (v) => edit(m, 'max', v), 1, 300, 1) +
          num('Cooldown · s', m.cool ?? 8, (v) => edit(m, 'cool', v), 0, 180, 1) +
          labelled('Action weights') +
          actions.map((k) => slider(k, m.weights, k, weights[k], 0, 100, 1)).join('') +
          btn(
            'Reset profile',
            () => {
              remember()
              delete A.autoMods[A.autoProfile]
              panel()
            },
            'RotateCcw',
            'wide solid',
          ))
  )
}
async function startAuto(enable) {
  if (!enable) {
    setMode('preview')
    play(false)
    renderUI()
    return
  }
  if (!P.stage) {
    remember()
    P.stage = 2
    environment(view, P)
  }
  setMode('auto')
  frame('Scene', 0.25)
  play(true)
  panel()
  await Promise.all(P.actors.map((a) => prepare(a, ['hcCard', 'hcCup', 'hcTap', 'hcThumbSlide'])))
}
function addCamera(at = t) {
  remember()
  setKey(
    P.cameras,
    at,
    [
      ...view.camera.position.toArray(),
      ...view.ctl.target.toArray(),
      P.fov,
      P.exposure,
      P.lightAngle,
      P.lightPower,
    ],
    P.easing,
  )
  timeline()
  toast('Camera and lighting keyed')
  if (dialog.open) stageDialog('Camera')
}
function stageDialog(tab = 'Scene') {
  stageTab = tab
  const o = view.objects[envIndex] || view.objects[0]
  const refresh = () => {
    view.settings(P)
    overlays()
    changed()
  }
  const stageSlider = (name, k, a, b, step = 0.1) =>
    range(name, P[k], a, b, step, (v) => {
      edit(P, k, v)
      refresh()
    })
  const storeLayout = () =>
    (P.layouts[P.stage] = view.objects.map(({ name, x, z, rotation }) => ({ name, x, z, rotation })))
  function objSlider(name, k) {
    return range(name, o[k], -3, 3, 0.01, (v) => {
      edit(o, k, v)
      if (k === 'rotation') o.obj.rotation.y = v
      else o.obj.position[k] = v
      storeLayout()
    })
  }
  let content = ''
  if (tab === 'Scene') {
    content =
      sel('Environment', scenes, scenes[P.stage], (_, i) => {
        remember()
        P.stage = i
        envIndex = 0
        environment(view, P)
        frame(i ? 'Scene' : 'Portrait', i ? 0.17 : 0.32)
        stageDialog(tab)
      }) +
      hint('These editable 3D sets use simplified furniture and lighting.') +
      sel('Add object', ['Select prop', ...props], 'Select prop', (name) => {
        if (name === 'Select prop') return
        remember()
        storeLayout().push({ name, x: 1.15, z: 0.9, rotation: 0 })
        environment(view, P)
        envIndex = view.objects.length - 1
        stageDialog(tab)
      }) +
      (o
        ? sel(
            'Edit object',
            view.objects.map((v, i) => i + 1 + ' · ' + v.name),
            view.objects.indexOf(o) + 1 + ' · ' + o.name,
            (_, i) => {
              envIndex = i
              stageDialog(tab)
            },
          ) +
          objSlider('Position X', 'x') +
          objSlider('Position Z', 'z') +
          objSlider('Turn', 'rotation') +
          row(
            btn(
              'Remove',
              () => {
                remember()
                storeLayout().splice(view.objects.indexOf(o), 1)
                environment(view, P)
                envIndex = 0
                stageDialog(tab)
              },
              'Trash2',
            ),
            btn(
              'Reset set',
              () => {
                remember()
                delete P.layouts[P.stage]
                envIndex = 0
                environment(view, P)
                stageDialog(tab)
              },
              'RotateCcw',
            ),
          )
        : '') +
      sel('In hand', ['None', ...handheld], A.held || 'None', (v) => {
        remember()
        A.held = v === 'None' ? '' : v
        hold(H, A.held)
      }) +
      slider('Actor position', A, 'position', 0, -3, 3, 0.05)
  } else if (tab === 'Camera') {
    content =
      sel(
        'Framing',
        ['Full body', 'Waist', 'Portrait', 'Face', 'Left hand', 'Right hand', 'Scene'],
        focus,
        (v) => frame(v),
      ) +
      line(
        ...['Front', 'Left', 'Right', '¾', 'Rear'].map((name, i) =>
          btn(name, () => frame(focus, [0, -pi / 2, pi / 2, 0.77, pi][i]), '', 'solid tiny'),
        ),
      ) +
      stageSlider('Field of view', 'fov', 15, 86, 1) +
      ck('Follow root travel', P.follow, (v) => edit(P, 'follow', v)) +
      row(
        btn('Key camera + light', () => addCamera(), 'DiamondPlus', 'soft grow'),
        btn(
          'Clear keys',
          () => {
            remember()
            P.cameras = []
            timeline()
            stageDialog(tab)
          },
          'X',
        ),
      ) +
      hint(
        P.cameras.length +
          ' camera keys. The sequence interpolates position, target, view angle and light settings.',
      ) +
      btn(
        'Capture PNG',
        () => {
          close()
          still('PNG')
        },
        'Camera',
        'solid wide',
      )
  } else {
    content =
      sel('Lighting', lights, lights[P.light], (_, i) => {
        P.light = i
        refresh()
      }) +
      stageSlider('Key azimuth', 'lightAngle', -170, 170, 1) +
      stageSlider('Intensity', 'lightPower', 0, 6, 0.05) +
      stageSlider('Exposure', 'exposure', 0.3, 2, 0.01) +
      color('Softbox color', P.lightColor, (v) => {
        P.light = 0
        P.lightColor = v
        refresh()
        stageDialog('Light')
      }) +
      color('Studio background', P.bg, (v) => {
        P.bg = v
        refresh()
      }) +
      btn('Key camera + light', () => addCamera(), 'DiamondPlus', 'soft wide')
  }
  popup('Scene studio', tabs(['Scene', 'Camera', 'Light'], tab, stageDialog) + content)
}
function settings() {
  popup(
    'Studio settings',
    sel('Quality', qualities, qualities[P.quality], (_, i) => {
      remember()
      P.quality = i
      view.settings(P)
      status()
      queueFit()
    }) +
      sel(
        'Renderer',
        ['Automatic', 'WebGL 2'],
        localStorage.animaBackend === 'gl' ? 'WebGL 2' : 'Automatic',
        async (v) => {
          localStorage.animaBackend = v === 'Automatic' ? 'auto' : 'gl'
          await persist()
          location.reload()
        },
      ) +
      hint(
        'Automatic tries WebGPU first. Quality controls pixel density, shadows, hair detail and still resolution. Renderer changes reload the studio.',
      ) +
      ck('Dock controls on left', document.body.classList.contains('dock'), (v) =>
        document.body.classList.toggle('dock', v),
      ) +
      ck('Adaptive resolution', P.adaptive !== false, (v) => {
        P.adaptive = v
        if (!v) view.adapt(1)
        changed()
      }) +
      ck('Show floor grid', view.grid.visible, (v) => {
        view.grid.visible = v
        overlays()
      }) +
      hr +
      line(
        btn('Unload tracker', releaseVision, 'RefreshCw'),
        btn(
          'Clear model cache',
          async () => {
            await clearModels()
            close()
            toast('Local model cache cleared')
          },
          'Trash2',
        ),
      ) +
      hr +
      '<a href="' +
      urlFor('NOTICES.txt', 'text/plain') +
      '" target="_blank">Asset credits and licenses</a>',
  )
}
function help() {
  popup(
    'Studio shortcuts',
    [
      'Drag • orbit the camera',
      'Right-drag • pan',
      'Scroll • zoom',
      'Space • play or pause',
      '← / → • step one frame',
      'K • key selected control',
      'Ctrl + S • save a version',
      'Ctrl + Z / Ctrl + Shift + Z • undo / redo',
      'Ctrl + C / Ctrl + V • copy / paste selection',
      'Del • remove selected key or block',
      'F • focus viewport',
      'G • grid',
      'Esc • exit focus or tool',
    ]
      .map((s) => hint(s))
      .join(''),
  )
}
function waveHTML() {
  return P.audio
    ? '<svg viewBox="0 0 192 30" preserveAspectRatio="none" width="100%" height="30">' +
        P.audio.peaks
          .map((n, i) => `<path stroke="#a499ec" d="M${i * 2} ${15 - n * 0.14}v${n * 0.28}"/>`)
          .join('') +
        '</svg>'
    : ''
}
function addAudio() {
  file('audio/*', async (f) => {
    toast('Analyzing local audio…')
    let info = await analyze(f)
    remember()
    P.audio = info
    P.bpm = info.bpm
    P.seconds = Math.max(P.seconds, info.duration)
    t = 0
    syncAudio()
    go(4, 'Capture')
  })
}
function capturePanel() {
  return (
    '<h3>Local tracking</h3>' +
    hint(
      'Track one stream at a time. Body motion is estimated from one view. Unobserved joints retain the base pose.',
    ) +
    ['face', 'pose', 'hand']
      .map((k) =>
        row(
          '<div class="grow">' + (k === 'pose' ? 'Body' : title(k)) + '</div>',
          btn('Camera', () => captureDialog(k), 'Camera', 'tiny solid'),
          btn('Video', () => file('video/*', (f) => captureDialog(k, f)), 'Film', 'tiny solid'),
        ),
      )
      .join('') +
    hr +
    '<h3>Speech & music</h3>' +
    hint(
      'Analyze loudness and zero crossings for approximate jaw and lip movement. Tempo is estimated from transients.',
    ) +
    btn('Load audio', addAudio, 'Music2', 'solid wide') +
    (P.audio
      ? hint(P.audio.name + ' · ' + P.audio.bpm + ' BPM') +
        waveHTML() +
        slider('Mouth response', P.audio, 'gain', 1, 0, 2) +
        row(
          btn(
            'Snap to tempo',
            () => {
              P.snap = 60 / P.bpm
              timeline()
              changed()
              toast('Grid set to one beat')
            },
            'Timer',
          ),
          btn(
            'Remove',
            () => {
              remember()
              P.audio = null
              syncAudio()
              panel()
            },
            'Trash2',
          ),
        )
      : '') +
    hr +
    btn('Import BVH or model', importDialog, 'Box', 'wide solid')
  )
}
let trackingWindow
async function captureDialog(k, f) {
  const photo = k === 'photo'
  popup(
    photo ? 'Webcam reference' : 'Capture ' + k,
    `<div class="media"><video playsinline muted id="feed"></video><canvas width="640" height="480" id="dots"></canvas></div><p data-report>Preparing video…</p><div id="captureBtns"></div>`,
  )
  const video = $('#feed'),
    dots = $('#dots'),
    msg = $('[data-report]'),
    note = (s) => (msg.textContent = s),
    local = { smooth: 0.42, gain: 1 }
  let stream,
    src,
    stop,
    active = false,
    keys = {},
    start = -1,
    at = 0,
    ended = false
  function finish() {
    ended = true
    video.pause()
    if (src) URL.revokeObjectURL(src)
    stream?.getTracks().forEach((t) => t.stop())
    stop?.()
    trackLive = null
    trackingWindow = null
  }
  dialog.addEventListener('close', finish, { once: true })
  function save() {
    if (!Object.keys(keys).length) return note('No detected frames to save.')
    remember()
    const c = newClip(title(k) + ' capture', keys, at)
    close()
    openTake(c)
  }
  function buttons() {
    into(
      '#captureBtns',
      photo
        ? btn(
            'Use this frame',
            async () => {
              let c = snapshot(video)
              close()
              return generate([c])
            },
            'Camera',
            'primary wide',
          )
        : range('Smoothing', local.smooth, 0, 0.94, 0.01, (v) => (local.smooth = v)) +
            range('Sensitivity', local.gain, 0.3, 1.6, 0.01, (v) => (local.gain = v)) +
            row(
              active
                ? btn('Finish clip', save, 'Square', 'primary grow')
                : btn(
                    'Record landmarks',
                    () => {
                      active = true
                      if (f) {
                        video.currentTime = 0
                        video.play()
                      }
                      buttons()
                    },
                    'Circle',
                    'primary grow',
                  ),
              f
                ? btn(
                    'Replay',
                    () => {
                      video.currentTime = 0
                      video.play()
                    },
                    'Repeat2',
                  )
                : '',
            ),
    )
  }
  try {
    if (f) {
      src = URL.createObjectURL(f)
      video.src = src
    } else {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 720 } },
        audio: false,
      })
      if (ended) {
        finish()
        return
      }
      video.srcObject = stream
    }
    await video.play()
    if (photo) {
      note('Face the camera in even light.')
      buttons()
      return
    }
    if (f) {
      video.pause()
      video.currentTime = 0
    }
    stop = await trackVideo(
      video,
      dots,
      k,
      note,
      (pose, time) => {
        trackLive = pose
        note(
          active
            ? 'Recording · ' + at.toFixed(1) + 's'
            : 'Tracking ' + Object.keys(pose).length + ' controls',
        )
        if (active) {
          if (start < 0) start = time
          if (time - start >= at) {
            at = time - start
            recordSample(keys, pose, at)
          }
        }
      },
      local,
    )
    if (ended) {
      finish()
      return
    }
    if (f) {
      video.playbackRate = 0.65
      video.onended = () => {
        if (active) save()
      }
      note('Press Record landmarks to process this video.')
    }
    buttons()
  } catch (e) {
    finish()
    note(e.message + ' · Check camera permission or choose a supported video.')
  }
}
function toggleTake() {
  if (!rec) {
    rec = { start: now(), last: -1, keys: {}, log: [], props: [] }
    play(true)
    toast('Recording the selected actor. Press the red stop control to edit.')
  } else {
    const data = rec
    rec = null
    if (data.last < 0.08) {
      transport()
      panel()
      return toast('Record a longer take.')
    }
    remember()
    const c = newClip('Take ' + (A.custom.length + 1), data.keys, data.last)
    c.decisions = data.log
    c.propEvents = data.props
    A.blocks.push({
      id: c.id,
      lane: 'Body',
      t: 0,
      len: c.duration,
      fade: 0,
      speed: 1,
      weight: 1,
      loop: false,
    })
    selBlock = A.blocks.length - 1
    A.keys = {}
    A.pose = {}
    delete A.editTake
    P.seconds = Math.max(c.duration, ...A.blocks.map((b) => b.t + b.len))
    setMode('sequence')
    go(5, 'Clips')
    seek(0)
    toast('Take added. Choose Edit source keys to refine individual joints.')
  }
  transport()
  panel()
}
function applyTake() {
  const clip = A.custom.find((c) => c.id === A.editTake)
  if (!clip || !Object.keys(A.keys).length) return toast('Set a key first.')
  remember()
  clip.keys = structuredClone(A.keys)
  clip.duration = P.seconds
  const present = A.blocks.filter((b) => b.id === clip.id)
  if (!present.length)
    A.blocks.push({
      id: clip.id,
      lane: 'Body',
      t: 0,
      len: clip.duration,
      fade: 0,
      speed: 1,
      weight: 1,
      loop: false,
    })
  selBlock = A.blocks.findIndex((b) => b.id === clip.id)
  A.keys = {}
  A.pose = {}
  delete A.editTake
  P.seconds = Math.max(P.seconds, ...A.blocks.map((b) => b.t + b.len))
  go(5, 'Clips')
  seek(A.blocks[selBlock].t)
  toast('Saved changes to ' + clip.label)
}
function openTake(c) {
  remember()
  A.editTake = c.id
  A.keys = structuredClone(c.keys)
  A.clip = 'idle'
  A.hand = ''
  A.pose = {}
  P.seconds = c.duration
  selected = Object.keys(A.keys)[0]
  setMode('preview')
  seek(0)
  go(4, 'Pose')
}
function toggleVideo() {
  if (videoRecorder) {
    videoRecorder.stop()
    return
  }
  if (!window.MediaRecorder || !view.screen.captureStream)
    return toast('Video capture unavailable in this browser.')
  const stream = view.screen.captureStream(30),
    prefer = P.mp4 ? 'video/mp4' : 'video/webm',
    mime = MediaRecorder.isTypeSupported(prefer) ? prefer : 'video/webm'
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 }),
    chunks = []
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
  }
  recorder.onstop = () => {
    stream.getTracks().forEach((s) => s.stop())
    download('ANIMA-performance.' + mime.split('/')[1], new Blob(chunks, { type: mime }))
    videoRecorder = null
    transport()
    panel()
  }
  recorder.start(1000)
  videoRecorder = recorder
  play(true)
  transport()
  panel()
  toast('Recording the 3D canvas without sound. Press the camera button again to save.')
}
async function saveVersion() {
  const c = canvas(168, 140),
    ctx = c.getContext('2d')
  view.draw()
  const source = view.screen,
    w = Math.min(source.width, source.height * 1.2)
  ctx.drawImage(source, (source.width - w) / 2, 0, w, source.height, 0, 0, 168, 140)
  let entry = {
    title: P.title,
    time: Date.now(),
    folder: P.folder || 'Projects',
    fav: false,
    thumb: c.toDataURL('image/webp', 0.76),
  }
  await db('put', P, 'save' + entry.time)
  await db('put', entry, 'info' + entry.time)
  await persist()
  close()
  toast('Version saved on this device')
  if (ui === 7) panel()
}
function saveProject() {
  download('ANIMA-project.anima', JSON.stringify(P), 'application/json')
}
function openProject() {
  file('.anima,.json', async (f) => {
    const p = JSON.parse(await f.text())
    if (!p.actors) throw Error('Invalid ANIMA project')
    remember()
    await rebuild(p)
  })
}
async function localProjects() {
  let keys = (await db('getAllKeys')).filter((k) => String(k).startsWith('info')).reverse(),
    infos = await Promise.all(keys.map((k) => db('get', k)))
  infos.sort((a, b) => b.fav - a.fav)
  function list(q = '') {
    into(
      '#saved',
      infos
        .filter((d) => (d.title + ' ' + d.folder).toLowerCase().includes(q.toLowerCase()))
        .map((d) =>
          row(
            `<button class="item grow" ${bind(async () => {
              remember()
              await rebuild(await db('get', 'save' + d.time))
            })}><img alt="" src="${esc(d.thumb)}"><span class="txt">${esc(d.title)}<br><small>${esc(d.folder)} · ${new Date(d.time).toLocaleDateString()}</small></span></button>`,
            icon(
              'Star',
              'Favorite',
              async () => {
                d.fav = !d.fav
                await db('put', d, 'info' + d.time)
                localProjects()
              },
              d.fav,
            ),
            icon('Trash2', 'Delete version', () =>
              confirmIt('Delete saved version', 'This removes the selected local save.', async () => {
                for (let k of ['info', 'save']) await db('delete', k + d.time)
                localProjects()
              }),
            ),
          ),
        )
        .join('') || hint('No matching versions.'),
    )
  }
  if ($('#local')) {
    into('#local', srch('', list, 'Search projects or folders') + '<div id="saved"></div>')
    list()
  }
}
function importDialog() {
  file('.glb,.gltf,.obj,.fbx,.bvh,.json', async (f) => {
    if (f.name.endsWith('.json')) {
      let c = JSON.parse(await f.text())
      if (!c.keys || !c.duration) throw Error('Expected an ANIMA motion')
      newClip(c.label, c.keys, c.duration)
      changed()
      go(4, 'Clips')
      return
    }
    let asset = await loadAsset(f)
    if (asset.clip) {
      let keys = importMotion(asset.clip, H)
      openTake(newClip(f.name, keys, asset.clip.duration))
      return
    }
    imported?.pivot.removeFromParent()
    imported = asset
    view.scene.add(imported.pivot)
    frame('Full body', 0)
    go(7, 'Import')
    toast('Reference model loaded. Return to the editor with Remove preview.')
  })
}
let exportRate = 24
function exportPanel() {
  const top = tab(['Export', 'Projects', 'Import'])
  if (sub[7] === 'Projects')
    return (
      top +
      row(
        btn('Save version', saveVersion, 'Save', 'primary grow'),
        btn(
          'Folder',
          () =>
            ask('Save folder', P.folder || 'Projects', (v) => {
              P.folder = v
              changed()
              panel()
            }),
          'Folder',
        ),
      ) +
      hint(
        'New versions go to ' + (P.folder || 'Projects') + '. Opening a save gives you an editable copy.',
      ) +
      row(btn('Project file', saveProject, 'Download'), btn('Restore', openProject, 'FolderOpen')) +
      '<div id="local"></div>'
    )
  if (sub[7] === 'Import')
    return (
      top +
      btn('Open asset', importDialog, 'Box', 'solid wide') +
      hint(
        'GLB, embedded glTF, compatible FBX and OBJ open as reference models. For a desktop Charbaby reconstruction, export an embedded GLB first. These previews are separate from the fitted editor character and are not saved.',
      ) +
      (imported
        ? btn(
            'Remove preview',
            () => {
              imported.pivot.removeFromParent()
              imported = null
              panel()
            },
            'X',
            'wide soft',
          ) +
          imported.clips
            .map((c) =>
              btn(
                'Retarget ' + c.name,
                () => {
                  const keys = importMotion(c, H)
                  openTake(newClip(c.name, keys, c.duration))
                },
                'Activity',
                'wide solid',
              ),
            )
            .join('')
        : '') +
      hint(
        'BVH and compatible embedded clips use matching humanoid joint names. Different rest poses can require correction.',
      ) +
      btn('Open project', openProject, 'FolderOpen', 'solid wide')
    )
  return (
    top +
    btn('Download rigged GLB', () => exportModel('glb'), 'Download', 'primary wide') +
    hint(
      'Includes the selected actor, outfit, skin weights, facial targets and baked motion. Record Autopilot as a take first. Live physics, props and lights are not baked.',
    ) +
    sel('Sample rate', [12, 24, 30, 60], exportRate, (v) => (exportRate = +v)) +
    line(
      ...['gltf', 'obj', 'bvh', 'clip'].map((ext) =>
        btn(ext.toUpperCase(), () => exportModel(ext), '', 'solid tiny'),
      ),
    ) +
    hint(
      'glTF embeds textures. OBJ is static geometry. BVH is skeletal motion in cm. Clip is editable ANIMA JSON.',
    ) +
    btn('Standalone HTML viewer', () => exportModel('viewer'), 'MonitorPlay', 'solid wide') +
    hr +
    '<h3>Photography</h3>' +
    row(
      btn('PNG', () => still('PNG'), 'Camera', 'solid grow'),
      btn('Transparent', () => still('Alpha'), 'ImagePlus', 'solid grow'),
    ) +
    btn('Four-view reference sheet', () => still('Sheet'), 'Images', 'solid wide') +
    hr +
    '<h3>Canvas video</h3>' +
    hint('Silent recording of the viewport. Native MP4 is offered when supported.') +
    (window.MediaRecorder?.isTypeSupported('video/mp4') ? ck('Use MP4', P.mp4, (v) => (P.mp4 = v)) : '') +
    btn(videoRecorder ? 'Finish and save' : 'Record video', toggleVideo, 'Video', 'wide solid') +
    hr +
    btn('Save editable project', saveProject, 'Save', 'solid wide') +
    hint(
      'Includes originals, fitted settings, timelines and custom clips. Remove references before sharing if needed.',
    ) +
    '<a target="_blank" href="' +
    urlFor('NOTICES.txt', 'text/plain') +
    '">Asset credits and licenses</a>'
  )
}
async function exportModel(type) {
  if (mode === 'auto' && type !== 'obj')
    return toast('Record a take first, then export from the sequence.')
  rendering = true
  play(false)
  let name = 'ANIMA-' + A.name
  try {
    const note = (s) => toast(s, 15000)
    if (type === 'obj') {
      download(name + '.obj', exportObj(H))
      toast('OBJ prepared')
      return
    }
    const duration = length()
    note('Sampling ' + duration.toFixed(1) + ' seconds of motion…')
    await tick()
    if (type === 'clip') {
      const keys = {}
      for (let i = 0; i <= duration * exportRate; i++)
        recordSample(keys, evaluate(A, i / exportRate, mode, P), i / exportRate)
      json(name + '-clip.json', { keys, duration, label: name })
      toast('Motion clip prepared')
      return
    }
    hold(H, null)
    const clip = await bake(H, A, P, duration, mode, exportRate, note)
    if (type === 'bvh') download(name + '.bvh', exportBVH(H, clip, exportRate))
    else {
      note('Encoding skinned meshes and materials…')
      const out = await gltf(H, clip, type !== 'gltf')
      if (type === 'gltf') json(name + '.gltf', out)
      else if (type === 'viewer') download(name + '.html', await viewer(out), 'text/html')
      else download(name + '.glb', out, 'model/gltf-binary')
    }
    toast('Prepared ' + type.toUpperCase() + ' export')
  } finally {
    rendering = false
    draw(0)
  }
}
async function still(type) {
  const { renderer: r, screen, scene, camera, ctl } = view,
    bg = scene.background,
    prev = camera.position.clone(),
    target = ctl.target.clone(),
    sheet = type === 'Sheet',
    w = sheet ? 650 : P.quality === 5 ? 3840 : P.quality > 1 ? 2400 : 1600,
    h = sheet ? 1240 : Math.min(4096, Math.round(w / camera.aspect))
  const result = canvas(sheet ? w * 4 : w, h),
    ctx = result.getContext('2d')
  rendering = true
  try {
    if (type === 'Alpha') scene.background = null
    r.setPixelRatio(1)
    r.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    for (let i = 0; i < (sheet ? 4 : 1); i++) {
      if (sheet) view.frame(H, 'Full body', [0, 0.76, pi / 2, pi][i])
      if (type !== 'Alpha') {
        ctx.fillStyle = P.bg
        ctx.fillRect(i * w, 0, w, h)
      }
      view.draw()
      ctx.drawImage(screen, i * w, 0, w, h)
    }
    result.toBlob((b) =>
      b ? download('ANIMA-' + type + '.png', b) : toast('Could not encode image. Reduce resolution.'),
    )
  } finally {
    scene.background = bg
    view.resize()
    camera.position.copy(prev)
    ctl.target.copy(target)
    rendering = false
    view.draw()
  }
}
function inputCanvas() {
  const el = view.screen,
    ray = new T.Raycaster(),
    mouse = new T.Vector2()
  let drag
  const cast = (e) => {
    let b = el.getBoundingClientRect()
    mouse.set((2 * (e.clientX - b.left)) / b.width - 1, 1 - (2 * (e.clientY - b.top)) / b.height)
    ray.setFromCamera(mouse, view.camera)
    return ray.intersectObjects(Object.values(H.meshes), false)[0]
  }
  const mark = (hit) => {
    if (hit?.object.name !== 'Skin' || !hit.uv) return
    let m = [hit.uv.x, hit.uv.y, paint, radius, strength]
    A.marks.push(m)
    dab(H.meshes.Skin, m)
  }
  el.addEventListener('pointerdown', (e) => {
    if (view.ctl.enabled || !H) return
    const hit = cast(e)
    if (!hit && tool !== 'Pose') return
    el.setPointerCapture(e.pointerId)
    remember()
    drag = { x: e.clientX, y: e.clientY, g: { ...A.groom }, m: { ...A.morph } }
    if (tool === 'Paint') mark(hit)
    if (tool === 'Pose') {
      playing = false
      audio.pause()
      let best = Infinity
      for (const n of H.names) {
        if (!focus.includes('hand') && n.match(/[1-3]$/) && n.includes('Hand')) continue
        let pt = H.bones[n].getWorldPosition(V()).project(view.camera),
          d = Math.hypot(mouse.x - pt.x, mouse.y - pt.y)
        if (d < best) {
          best = d
          selected = n
        }
      }
      drag.v = capturePose(H)[selected]
      drag.bone = selected
      if (/(Hand|Foot)$/.test(selected) && !e.altKey) {
        drag.chain = limb(H, selected)
        drag.plane = new T.Plane().setFromNormalAndCoplanarPoint(
          view.camera.getWorldDirection(V()),
          drag.chain.e,
        )
        drag.start = ray.ray.intersectPlane(drag.plane, V())
      }
      panel()
      timeline()
    }
    if (tool === 'Sculpt') {
      const p = H.root.worldToLocal(hit.point.clone()),
        eye = H.j.LeftEye,
        s = eye.x,
        x = Math.abs(p.x) / s,
        y = (p.y - eye.y) / s
      drag.knobs =
        y > 0.45
          ? ['head-scale-horiz', 'forehead-scale-vert']
          : y < -2.1
            ? ['chin-width', 'chin-height']
            : y < -1.45
              ? ['mouth-scale-horiz', 'mouth-scale-vert']
              : x < 0.63
                ? ['nose-scale-horiz', 'nose-scale-vert']
                : y < -0.35
                  ? ['l-cheek-volume', 'l-cheek-trans-vertical']
                  : ['l-eye-scale', 'l-eye-height2']
      if (p.x < 0) drag.knobs = drag.knobs.map((k) => k.replace(/^l-/, 'r-'))
    }
  })
  el.addEventListener('pointermove', (e) => {
    if (!drag) return
    const dx = (e.clientX - drag.x) / 140,
      dy = (drag.y - e.clientY) / 140
    if (tool === 'Paint') {
      mark(cast(e))
      return
    }
    if (tool === 'Pose') {
      if (drag.chain && drag.start) {
        const b = el.getBoundingClientRect()
        mouse.set((2 * (e.clientX - b.left)) / b.width - 1, 1 - (2 * (e.clientY - b.top)) / b.height)
        ray.setFromCamera(mouse, view.camera)
        const point = ray.ray.intersectPlane(drag.plane, V())
        if (point) {
          const goal = point.sub(drag.start).add(drag.chain.e)
          Object.assign(A.pose, solveLimb(H, drag.chain, goal))
          pendingScreen = true
        }
        return
      }
      pendingScreen = true
      const v = drag.v.slice()
      v[2] += dy
      v[e.shiftKey ? 0 : 1] += dx
      A.pose[drag.bone] = v
      return
    }
    if (tool === 'Comb') A.groom.comb = clamp(drag.g.comb + dx, -1, 1)
    if (tool === 'Cut') A.groom.length = clamp(drag.g.length - dy, 0.66, 1.45)
    if (tool === 'Shape') A.groom.volume = clamp(drag.g.volume + dx * 0.22, 0.92, 1.36)
    if (drag.knobs)
      drag.knobs.forEach((k, i) => {
        A.morph[k] = clamp((drag.m[k] || 0) + (i ? dy : dx), -1, 1)
        if (sym && k.match(/^[lr]-/)) A.morph[(k[0] === 'l' ? 'r' : 'l') + k.slice(1)] = A.morph[k]
      })
    queueFit()
  })
  el.addEventListener('lostpointercapture', () => {
    if (drag) {
      drag = null
      changed()
      panel()
    }
  })
  $('#inspector').addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#pattern')) return
    let r = $('#pattern').getBoundingClientRect()
    remember()
    let move = (ev) => {
      A.fabric.flare = 1 + 0.21 * clamp((ev.clientX - r.left) / r.width)
      A.fabric.hem = 0.84 + 0.38 * clamp((ev.clientY - r.top) / r.height)
      panel()
      queueFit()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', () => window.removeEventListener('pointermove', move), {
      once: true,
    })
  })
  const grip = $('#grip')
  grip.onpointerdown = (e) => {
    grip.setPointerCapture(e.pointerId)
    grip.onpointermove = (ev) =>
      document.documentElement.style.setProperty(
        '--sidebar',
        clamp(
          document.body.classList.contains('dock') ? ev.clientX - 88 : innerWidth - ev.clientX,
          265,
          520,
        ) + 'px',
      )
  }
  grip.onlostpointercapture = () => (grip.onpointermove = null)
  document.addEventListener('keydown', (e) => {
    if (dialog.open || e.target.matches('input,textarea,select') || !initialized) return
    const k = e.key.toLowerCase(),
      ctrl = e.ctrlKey || e.metaKey
    const fn = (
      ctrl
        ? {
            z: () => undo(e.shiftKey),
            y: () => undo(true),
            s: saveVersion,
            c: copySelected,
            v: () => pasteSelected(),
          }
        : {
            ' ': () => play(),
            arrowleft: () => seek(t - 1 / 30),
            arrowright: () => seek(t + 1 / 30),
            home: () => frame(focus, 0),
            f: full,
            g: () => {
              view.grid.visible = !view.grid.visible
              overlays()
            },
            delete: deleteSelected,
            k: () => keyPose(false),
            escape: () => {
              document.body.classList.remove('full', 'hide-panel')
              setTool('Orbit')
              panel()
            },
          }
    )[k]
    if (fn) {
      e.preventDefault()
      Promise.resolve(fn()).catch(fail)
    }
  })
}
let last = 0,
  frames = 0,
  stamp = 0,
  lastDraw = 0,
  followed = V(),
  dropped = 0
function propAt(a, time) {
  let held = a.held
  function cue(clip, u) {
    const event = clip?.propEvents?.findLast((e) => e.t <= u)
    if (event) held = event.name
  }
  if (mode === 'sequence') {
    for (const b of a.blocks) {
      if (
        time < b.t ||
        time >= b.t + b.len ||
        a.mix[b.lane]?.mute ||
        !['Props', 'Body', 'Right hand', 'Right arm'].includes(b.lane)
      )
        continue
      const c = a.custom.find((c) => c.id === b.id)
      if (!c?.propEvents) continue
      let u = (time - b.t) * (b.speed || 1) * (a.mix[b.lane]?.speed || 1) + (b.offset || 0)
      u = b.loop ? u % c.duration : Math.min(c.duration, u)
      cue(c, b.reverse ? c.duration - u : u)
    }
  } else
    cue(
      a.custom.find((c) => c.id === (a.editTake || a.clip)),
      time,
    )
  return held
}
function draw(dt) {
  if (!view || !H || rendering) return
  if (imported) imported.mixer.setTime(t)
  if (mode !== 'auto') for (const item of view.objects) item.obj.visible = true
  for (let [i, h] of humans.entries()) {
    const a = P.actors[i]
    if (!a) continue
    h.root.visible = a.visible && !imported
    if (!h.root.visible) continue
    let extra = {},
      time = t
    if (mode === 'auto' && playing) {
      extra = decide(h, a, dt, view)
      if (i === P.active && $('#task'))
        $('#task').textContent =
          (extra.state === 'Approach' ? 'Walking to ' : '') + (extra.target?.name || extra.goal)
    } else if (mode === 'auto') extra = h.brain || {}
    else {
      h.root.position.x = a.position
      const prop = propAt(a, time)
      hold(h, prop)
      if (prop) {
        const obj = view.objects.find((k) => k.name === prop && k.obj.visible)
        if (obj) obj.obj.visible = false
      }
    }
    if (i === P.active && trackLive) extra.live = trackLive
    if (a.gaze === 'Camera') {
      const local = h.bones.Head
      const dir = view.camera.position
        .clone()
        .sub(local.getWorldPosition(V()))
        .normalize()
        .applyQuaternion(local.getWorldQuaternion(Q()).invert())
      h.look = {
        x: clamp(Math.atan2(dir.x, dir.z) / 0.72, -0.78, 0.78),
        y: clamp(-Math.asin(clamp(dir.y, -1, 1)) / 0.63, -0.65, 0.65),
      }
    }
    const pose = evaluate(a, time, mode, P, extra)
    applyPose(h, a, pose, time, dt, P)
  }
  if (P.cameras.length && mode === 'sequence') {
    const c = keyAt(P.cameras, t)
    view.camera.position.fromArray(c)
    view.ctl.target.fromArray(c, 3)
    view.camera.fov = c[6]
    view.camera.updateProjectionMatrix()
    view.renderer.toneMappingExposure = c[7]
    view.key.position.x = 4 * Math.sin((c[8] * pi) / 180)
    view.key.position.z = 4 * Math.cos((c[8] * pi) / 180)
    view.key.intensity = c[9]
  } else if (P.follow && P.root && mode !== 'auto') {
    let pos = H.bones.Hips.position.clone().sub(H.base.Hips)
    pos.y = 0
    const delta = pos.clone().sub(followed)
    view.camera.position.add(delta)
    view.ctl.target.add(delta)
    followed = pos
  } else followed.set(0, 0, 0)
  if (rec) {
    const time = (now() - rec.start) / 1000
    if (time - rec.last > 1 / 25) {
      const sample = capturePose(H)
      sample.$[0] -= A.position
      recordSample(rec.keys, sample, time)
      const prop = H.held?.name || ''
      if (rec.props.at(-1)?.name !== prop) rec.props.push({ t: time, name: prop })
      if (H.brain?.goal && rec.log.at(-1)?.goal !== H.brain.goal)
        rec.log.push({ t: time, goal: H.brain.goal })
      rec.last = time
    }
  }
  view.draw()
}
function animate(ms) {
  requestAnimationFrame(animate)
  if (!initialized || rendering) return
  if (ms - lastDraw < ([32, 20, 14, 12, 10, 12][P.quality] || 15)) return
  if (!playing && !trackLive && !rec && !simulation && !imported && !pendingScreen && ms - lastDraw < 300)
    return
  lastDraw = ms
  pendingScreen = false
  let dt = last ? Math.min((ms - last) / 1000, 0.11) : 0
  last = ms
  if (playing) {
    t += dt * rate
    if (P.audio && !audio.paused && audio.currentTime < P.audio.duration) t = audio.currentTime
    if (t >= length()) {
      if (P.loop) {
        t = 0
        syncAudio()
      } else {
        t = length()
        play(false)
      }
    }
  }
  if (simulation && ms > simulation.next && !busy) {
    ageAt(simulation.age)
    simulation.next = ms + 520
    simulation.age += 4
    if (simulation.age >= 89) simulation = null
    refit(true).catch(fail)
    changed()
    panel()
  }
  draw(playing ? dt * rate : 0)
  syncCursor()
  frames++
  if (!stamp) stamp = ms
  if (ms - stamp > 1600) {
    const fps = Math.round((frames * 1000) / (ms - stamp))
    if ($('#fps')) $('#fps').textContent = playing && fps > 0 ? fps + ' FPS' : playing ? '' : 'Paused'
    if (playing && P.adaptive !== false && stamp > 0) {
      if (fps < 19) dropped++
      else dropped = 0
      if (dropped === 2) view.adapt(0.72)
    }
    frames = 0
    stamp = ms
  }
}
async function boot() {
  let current
  try {
    current = await db('get', 'current')
  } catch (e) {
    storage = false
  }
  if (current?.actors?.length) P = current
  A = P.actors[P.active]
  $('#progress').textContent = 'Loading mesh, rig and shape controls…'
  ;[view] = await Promise.all([studio($('main'), P), initBase()])
  environment(view, P)
  $('#progress').textContent = 'Fitting clothing and preparing materials…'
  for (let a of P.actors) {
    const h = await createHuman(a)
    view.scene.add(h.root)
    humans.push(h)
    h.root.position.x = a.position
  }
  H = humans[P.active]
  inputCanvas()
  syncAudio()
  view.frame(H, focus, angle)
  view.ctl.addEventListener('change', () => (pendingScreen = true))
  $('#progress').textContent = 'Rendering the first frame…'
  draw(0)
  initialized = true
  renderUI(true)
  $('#loading').hidden = true
  requestAnimationFrame(animate)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && dirty) persist()
    last = 0
  })
  if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('sw.js').catch(console.warn)
}
boot().catch((e) => {
  console.error(e)
  into(
    '#loading',
    '<h3>Could not open the studio</h3>' +
      hint(
        location.protocol === 'file:' && !document.querySelector('[id^=pack-]')
          ? 'Open this project from GitHub Pages or a local server so the asset packs can load.'
          : e.message,
      ) +
      btn(
        'Retry in WebGL 2',
        () => {
          localStorage.animaBackend = 'gl'
          location.reload()
        },
        'RefreshCw',
        'primary',
      ) +
      btn(
        'Start fresh',
        async () => {
          await db('delete', 'current')
          location.reload()
        },
        'FilePlus',
      ),
  )
})
