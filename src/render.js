import * as T from 'three'
import {WebGPURenderer} from 'three/webgpu'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {V,canvas} from './human.js'
import {clamp} from './catalog.js'
export async function studio(host,doc){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(doc.fov,1,.008,100)
 const opts={alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'}
 let renderer,backend='WebGL 2'
 if(navigator.gpu&&localStorage.animaBackend!=='gl'&&await navigator.gpu.requestAdapter().catch(()=>null)){
  try{
   renderer=new WebGPURenderer(opts);await renderer.init()
   if(renderer.backend.isWebGPUBackend)backend='WebGPU';else renderer=null
  }catch(e){console.warn('WebGPU fallback',e);renderer=null}
 }
 if(!renderer)renderer=new T.WebGLRenderer(opts)
 const screen=renderer.domElement
 host.prepend(screen)
 screen.addEventListener('webglcontextrestored',()=>location.reload())
 screen.addEventListener('webglcontextlost',e=>{e.preventDefault()})
 if(backend==='WebGPU')renderer.onDeviceLost=()=>{localStorage.animaBackend='gl';location.reload()}
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.outputColorSpace=T.SRGBColorSpace
 renderer.setClearColor(0,0)
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
 const ctl=new OrbitControls(camera,screen)
 ctl.enableDamping=true;ctl.dampingFactor=.15;ctl.minDistance=.085;ctl.maxDistance=14;ctl.maxPolarAngle=Math.PI*.91;ctl.screenSpacePanning=true;ctl.target.set(0,1.38,0)
 const hemi=new T.HemisphereLight(0xfff7f4,0xcbc9eb,1.05)
 const key=new T.DirectionalLight(),rim=new T.DirectionalLight(),fill=new T.DirectionalLight()
 scene.add(hemi,key,rim,fill,key.target)
 key.target.position.set(0,1,0);key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.1,far:15});key.shadow.normalBias=.003
 if(backend==='WebGL 2'){
  const m=new T.PMREMGenerator(renderer),env=new RoomEnvironment()
  scene.environment=m.fromScene(env,.04).texture;scene.environmentIntensity=.38;env.dispose();m.dispose()
 }else{
  const c=canvas(512,256),ctx=c.getContext('2d')
  ctx.fillStyle='#666775';ctx.fillRect(0,0,512,256);ctx.fillStyle='white';ctx.fillRect(20,40,110,110);ctx.fillRect(320,80,30,46)
  const tex=new T.CanvasTexture(c);tex.mapping=T.EquirectangularReflectionMapping;scene.environment=tex;scene.environmentIntensity=.37
 }
 const plane=new T.Mesh(new T.PlaneGeometry(40,40),new T.ShadowMaterial({opacity:.3}));plane.rotation.x=-Math.PI/2;plane.receiveShadow=true;scene.add(plane)
 const grid=new T.GridHelper(14,56,0xadb0cd,0x9899ab);grid.material.transparent=true;grid.material.opacity=.15;grid.position.y=-.003;scene.add(grid);grid.visible=false
 let size=1,q,scale=1
 function resize(){const w=host.clientWidth,h=host.clientHeight;if(w*h<1)return
  camera.aspect=w/h;camera.updateProjectionMatrix();size=Math.min(devicePixelRatio*1.4,[.8,1.12,1.4,1.65,2,2][q]||1)
  renderer.setPixelRatio(size*scale);renderer.setSize(w,h,false)
 }
 const obs=new ResizeObserver(resize);obs.observe(host)
 function settings(p){
  if(q!==p.quality){q=p.quality;resize()}
  const l=p.light,ang=p.lightAngle*Math.PI/180
  key.position.set(4*Math.sin(ang),[3.7,3.2,2.6,2.4,3.3,2.2,3.6][l],4*Math.cos(ang));key.color.set([p.lightColor,'#dfedff','#ffc185','#ff93dc','#fff4ed','#ffffff','#dedcff'][l]);key.intensity=p.lightPower
  key.castShadow=q>1;rim.position.set(2.1,3,-2);rim.color.set(['#dfdcff','#f2eddc','#ffd09e','#659fff','#ffd4b2','#ffffff','#83bbff'][l]);rim.intensity=[2.7,1.5,3.2,4.2,2,.6,3.5][l]
  fill.position.set(2,1.9,1.65);fill.color.set(l===3?'#84adff':'#e0e4ff');fill.intensity=l===4?.06:.52;hemi.intensity=l===4?.22:.75
  scene.environmentIntensity=l===4?.12:.26;renderer.toneMappingExposure=p.exposure
  camera.fov=p.fov;camera.updateProjectionMatrix()
  host.style.setProperty('--field',p.bg);host.style.setProperty('--glow',new T.Color(p.bg).multiplyScalar(2.1).getStyle())
 }
 function frame(h,mode='Portrait',angle=.34){
  const high=h.j.LeftEye.y,full=high*1.07;let center=V(0,high-.15,.04),height=.64
  if(mode==='Full body'){center=V(0,full*.515,0);height=full*1.16}
  if(mode==='Face'){center=V(0,high-.02,.065);height=.335}
  if(mode==='Waist'){center=V(0,full*.76,0);height=full*.61}
  if(mode==='Scene'){center=V(0,1,0);height=3.75}
  if(mode.includes('hand')){const loc=h.bones[mode.split(' ')[0]+'Hand'];center=loc.getWorldPosition(V());height=.36}
  if(!mode.includes('hand'))center.x+=h.root.position.x
  let elevation=mode==='Scene'?.35:mode==='Portrait'?.085:.045
  const dir=V(Math.sin(angle)*Math.cos(elevation),Math.sin(elevation),Math.cos(angle)*Math.cos(elevation))
  const distance=height*.5/Math.tan(camera.fov*Math.PI/360)/clamp(camera.aspect/.91,.6,1)
  ctl.target.copy(center);camera.position.copy(center).addScaledVector(dir,distance);ctl.update()
 }
 settings(doc);resize()
 return {renderer,screen,backend,scene,key,ctl,camera,grid,resize,settings,frame,draw(){ctl.update();renderer.render(scene,camera)},adapt(v){scale=clamp(v,.66,1);resize()}}
}
