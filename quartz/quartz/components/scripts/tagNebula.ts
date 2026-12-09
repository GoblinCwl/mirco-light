import {deepSpaceTexture} from './deepSpaceTexture'
import {tagCameraOverview,tagCameraTarget,projectTagPoint,interpolateTagCamera,type TagCamera} from '../../util/tagCamera'
import {bindTagOrbitDrag} from './tagOrbitDrag'
import type {TagStats} from '../../util/tagIndex'
import {tagRiverLanes,tagLaneOrbit,tagOrbitRadius,type TagOrbit,layoutTagRiver,tagRandom,tagStarPositions,tagRiverPosition,tagStarMotion,tagFocusAngle,type ClusterBounds,type GalaxyWindow} from '../../util/tagClusters'

type Cluster = ClusterBounds & {
 entry:HTMLElement;stars:ReturnType<typeof tagStarPositions>
 visible?:boolean;scale:number;hover:number;screenX:number;screenY:number
}
const color=(rgb:number[],alpha:number)=>`rgba(${rgb.join(',')},${alpha})`
// One silhouette per work, drawn in camera space so inspection stays crisp.
const starShape=new Path2D('M0 -1 Q.12 -.2 .83 0 Q.12 .2 0 1 Q-.12 .2 -.83 0 Q-.12 -.2 0 -1Z')

const GALAXY_TEXTURE_RADIUS=880
const turn=2*Math.PI

type Stroke={shape:Path2D;tint:string;width:number}
type Glimmer=Stroke & {phase:number;period:number}
type RiverLayer={distance:HTMLCanvasElement;motionPlate:HTMLCanvasElement;tracks:Stroke[];flows:Glimmer[]}

// Adjacent exposures share a spine. Their separation varies along the orbit.
function traceOrbit(shape:Path2D,orbit:TagOrbit,start:number,length:number){
 const steps=Math.max(2,Math.ceil(length*54))
 for(let i=0;i<=steps;i++){
  const angle=start+length*i/steps,r=tagOrbitRadius(angle,orbit)
  const x=Math.cos(angle)*r,y=Math.sin(angle)*r
  if(i)shape.lineTo(x,y);else shape.moveTo(x,y)
 }
}
function drawRiverFlow(ctx:CanvasRenderingContext2D,flows:Glimmer[],time:number){
 for(const flow of flows){
  const age=(time/flow.period+flow.phase)%1
  if(age>.42)continue
  ctx.globalAlpha=.50*Math.sin(Math.PI*age/.42)**2
  ctx.strokeStyle=flow.tint;ctx.lineWidth=flow.width;ctx.stroke(flow.shape)
 }
 ctx.globalAlpha=1
}
function buildRiver(light:boolean,galaxy:GalaxyWindow,layer:number):RiverLayer {
 const random=tagRandom(73129+layer*1973),outer=GALAXY_TEXTURE_RADIUS
 const inner=outer*galaxy.innerRadius/galaxy.outerRadius,band=outer-inner
 const palette=light?[[76,114,153],[58,134,131],[137,100,154],[163,104,123],[169,130,80],[112,122,136]]:
  [[145,190,238],[122,205,192],[180,153,222],[222,151,178],[230,192,141],[209,217,227]]
 const tracks:Stroke[]=[],flows:Glimmer[]=[]
 const distance=document.createElement('canvas')
 distance.width=distance.height=1024
 const sky=distance.getContext('2d')!
 sky.scale(distance.width/(outer*2),distance.height/(outer*2));sky.translate(outer,outer)
 const groups=new Map<string,Path2D>()
 for(let lane=0;lane<tagRiverLanes.length;lane++){
  const spine=tagLaneOrbit(inner,band,lane)
  spine.base+=band*.016*(layer-1)
  if(layer===1){
   const shape=new Path2D();traceOrbit(shape,spine,0,turn)
   tracks.push({shape,tint:color(palette[5],light?.22:.30),width:.8})
  }
  // Diffuse dust follows the same arcs as the fine exposures.
  for(let i=0;i<160;i++){
   const a=random()*turn,r=tagOrbitRadius(a,spine)+(random()-.5)*band*.06
   const size=band*(.028+random()*.07)
   const rgb=palette[(lane+layer+Math.floor(random()*3))%palette.length]
   for(let k=0;k<7;k++){
    const theta=a+(random()-.5)*.12,radius=r+(random()-.5)*size
    sky.fillStyle=color(rgb,.12+random()*.29)
    sky.fillRect(radius*Math.cos(theta),radius*Math.sin(theta),.65,.65)
   }
  }
  for(let i=0;i<[42,69,26,48][lane];i++){
   const orbit={...spine,spread:(random()+random()-1)*.18}
   const start=random()*turn,length=.14+random()**1.8*4.3
   const rgb=palette[Math.floor(random()*palette.length)]
   const bright=i%6===0,width=bright?.95:.62
   const opacity=(light?.30:.40)*(bright?1:.58)
   for(const [from,to,strength] of [[0,.12,.35],[.12,.87,1],[.87,1,.35]]){
    const tint=color(rgb,opacity*strength),key=tint+width
    let shape=groups.get(key)
    if(!shape){shape=new Path2D();groups.set(key,shape);tracks.push({shape,tint,width})}
    traceOrbit(shape,orbit,start+from*length,(to-from)*length)
   }
   if(i%13===0){
    const phase=random(),period=8+random()*8
    for(let j=0;j<4;j++){
     const shape=new Path2D()
     traceOrbit(shape,orbit,start+length*(.36+j*.04),length*.04)
     flows.push({shape,tint:color(rgb,.62),width:1,phase:phase-j*.026+1,period})
    }
   }
  }
 }
 // A moving camera can composite the static exposures in one draw per layer.
 // At rest the paths are drawn at the final camera resolution.
 const motionPlate=document.createElement('canvas')
 motionPlate.width=motionPlate.height=2048
 const plate=motionPlate.getContext('2d')!
 plate.scale(motionPlate.width/(2*outer),motionPlate.height/(2*outer))
 plate.translate(outer,outer);plate.lineJoin='round';plate.lineCap='round'
 for(const track of tracks){
  plate.strokeStyle=track.tint;plate.lineWidth=track.width;plate.stroke(track.shape)
 }
 return {distance,motionPlate,tracks,flows}
}

export function setupTagNebula(root:HTMLElement,stats:TagStats,types:ReadonlyMap<string,"article"|"repo"|"video"|"share">) {
 const stage=root.querySelector<HTMLElement>('[data-tag-nebula]')!,canvas=stage.querySelector<HTMLCanvasElement>('canvas')!,ctx=canvas.getContext('2d')!
 const lifecycle=new AbortController(),signal=lifecycle.signal,reduced=matchMedia('(prefers-reduced-motion:reduce)')
 const entries=new Map([...stage.querySelectorAll<HTMLElement>('[data-tag-name]')].map(entry=>[entry.dataset.tagName!,entry]))
 let starTones:{tint:string;halo:CanvasGradient}[]=[]
 let clusters:Cluster[]=[],width=0,height=0,frame=0,disposed=false,light=false
 const toneIndex={article:0,repo:1,video:2,share:3}
 const countsByTag=new Map(stats.counts.map(item=>[item.tag,item]))
 const start=performance.now()
 const angularSpeed=.021
 let galaxy:GalaxyWindow={centerX:0,centerY:0,innerRadius:1,outerRadius:1}
 let flowTime=0,lastFlow=0,stageVisible=false,rotationOffset=0,wheelAngle=0,inertiaVelocity=0,resizeTimer:ReturnType<typeof setTimeout>|undefined
 let pointer:{x:number;y:number}|undefined,space:HTMLCanvasElement|undefined
 let rivers:RiverLayer[]=[]
 let panelOpen=false
 let focusMotion:{from:number;target:number;elapsed:number;duration:number;arrived?:()=>void}|undefined
 let camera=tagCameraOverview(),inspecting:string|undefined
 let cameraMotion:{from:TagCamera;tag?:string;angle:number;elapsed:number;duration:number;arrived?:()=>void}|undefined
 const resetFocus=()=>{
  lastFlow=performance.now();panelOpen=false;focusMotion=undefined;inspecting=undefined
  cameraMotion={from:{...camera},angle:0,elapsed:0,duration:.22}
  requestPaint()
 }
 let drag:{id:number;x:number;y:number;lastX:number;lastY:number;lastTime:number;velocity:number;active:boolean}|undefined,suppressClick=false
 const freeTextures=()=>{for(const river of rivers){river.distance.width=0;river.motionPlate.width=0}rivers=[];space&&(space.width=0)}
 const positionClusters=()=>{
  const travel=flowTime*angularSpeed+rotationOffset
  clusters.forEach(cluster=>{
   const position=tagRiverPosition(cluster,travel,galaxy)
   cluster.x=position.x;cluster.y=position.y
   const screen=projectTagPoint(position,camera,width,height);cluster.screenX=screen.x;cluster.screenY=screen.y
   const margin=(cluster.radius+120)*camera.scale
   const visible=screen.x>=-margin&&screen.x<=width+margin&&screen.y>=-margin&&screen.y<=height+margin
   if(!visible&&cluster.visible===false)return
   cluster.visible=visible
   cluster.entry.style.transform=`translate3d(${screen.x.toFixed(2)}px,${screen.y.toFixed(2)}px,0) translate(-50%,-50%) scale(${camera.scale.toFixed(4)})`
  })
 }
 const rebuild=()=>{
  if(disposed||stage.clientWidth<1)return
  width=stage.clientWidth;height=stage.clientHeight
  const layout=layoutTagRiver(stats.counts,width,height);galaxy=layout.galaxy
  const ratio=Math.min(devicePixelRatio||1,3)
  canvas.width=Math.ceil(width*ratio);canvas.height=Math.ceil(height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0)
  light=document.documentElement.getAttribute('saved-theme')!=='dark'
  freeTextures();rivers=[0,1,2].map(layer=>buildRiver(light,galaxy,layer));space=deepSpaceTexture(width,height,light,true)
  const stellarPalette=light?[[77,122,170],[56,136,120],[155,88,142],[164,127,68]]:[[158,198,242],[134,218,191],[232,169,216],[240,205,150]]
  starTones=stellarPalette.map(rgb=>{
   const halo=ctx.createRadialGradient(0,0,0,0,0,2.8)
   halo.addColorStop(0,color(rgb,light?.50:.72))
   halo.addColorStop(.24,color(rgb,light?.25:.38))
   halo.addColorStop(.58,color(rgb,light?.07:.12))
   halo.addColorStop(1,color(rgb,0))
   return {tint:color(rgb,1),halo}
  })
  clusters=layout.clusters.map(bounds=>{
   const entry=entries.get(bounds.tag)!
   const members=countsByTag.get(bounds.tag)?.members??[]
   entry.style.width=`${bounds.radius*2}px`;entry.style.height=`${bounds.radius*1.5}px`
   return {...bounds,screenX:bounds.x,screenY:bounds.y,entry,stars:tagStarPositions(bounds.tag,members,bounds.radius),scale:1,hover:0}
  })
  positionClusters();requestPaint()
 }
 function paint(now:number) {
  frame=0;if(disposed||document.hidden)return
  let cameraArrived:(()=>void)|undefined
  const delta=lastFlow?Math.min((now-lastFlow)/1000,.12):1/60
  if(!reduced.matches&&lastFlow&&!drag?.active&&!inspecting)flowTime+=delta
  // Ease manual navigation into the same orbit used by automatic drift.
  const wheelStep=wheelAngle*(reduced.matches?1:1-Math.exp(-delta/.22))
  rotationOffset+=wheelStep;wheelAngle-=wheelStep
  if(Math.abs(wheelAngle)<.00001)wheelAngle=0
  if(reduced.matches)inertiaVelocity=0
  if(!drag?.active&&inertiaVelocity!==0){
   const decay=Math.exp(-delta/.42)
   rotationOffset+=inertiaVelocity*.42*(1-decay)
   inertiaVelocity*=decay
   if(Math.abs(inertiaVelocity)<.0005)inertiaVelocity=0
  }
  if(focusMotion){
   const motion=focusMotion
   motion.elapsed+=delta
   const progress=reduced.matches?1:Math.min(1,motion.elapsed/motion.duration)
   const eased=progress*progress*(3-2*progress)
   rotationOffset=motion.from+(motion.target-motion.from)*eased-flowTime*angularSpeed
   if(progress===1){focusMotion=undefined;motion.arrived?.()}
  }
  if(cameraMotion){
   const motion=cameraMotion;motion.elapsed+=delta
   const cluster=motion.tag?clusters.find(item=>item.tag===motion.tag):undefined
   const target=cluster?tagCameraTarget(tagRiverPosition(cluster,motion.angle,galaxy),width,height):tagCameraOverview()
   const progress=reduced.matches?1:Math.min(1,motion.elapsed/motion.duration)
   camera=interpolateTagCamera(motion.from,target,progress)
   if(progress===1){cameraMotion=undefined;cameraArrived=motion.arrived}
  }else if(inspecting){
   const cluster=clusters.find(item=>item.tag===inspecting)
   if(cluster)camera=tagCameraTarget(tagRiverPosition(cluster,flowTime*angularSpeed+rotationOffset,galaxy),width,height)
  }
  lastFlow=now
  // Read geometry before moving labels, and only when pointer hit-testing needs it.
  const box=pointer?stage.getBoundingClientRect():undefined,focused=document.activeElement
  const elapsed=(now-start)/1000,travel=flowTime*angularSpeed+rotationOffset
  positionClusters();ctx.clearRect(0,0,width,height)
  if(space){ctx.save();ctx.globalAlpha=.65;ctx.drawImage(space,0,0,width,height);ctx.restore()}
  ctx.save();ctx.translate(width/2+camera.x,height/2+camera.y);ctx.scale(camera.scale,camera.scale);ctx.translate(-width/2,-height/2)
  for(const [layer,river] of rivers.entries()){
   const phase=layer*Math.PI*2/3
   const weave=reduced.matches||layer===1?0:(Math.sin(flowTime*.38+phase)-Math.sin(phase))*.024+flowTime*(layer-1)*.0018
   const dilation=reduced.matches||layer===1?1:1+Math.sin(flowTime*.28+phase)*.006
   ctx.save();ctx.translate(galaxy.centerX,galaxy.centerY);ctx.rotate(travel+weave);ctx.scale(dilation,dilation)
   ctx.scale(galaxy.outerRadius/GALAXY_TEXTURE_RADIUS,galaxy.outerRadius/GALAXY_TEXTURE_RADIUS)
   ctx.lineJoin='round';ctx.lineCap='round'
   ctx.drawImage(river.distance,-GALAXY_TEXTURE_RADIUS,-GALAXY_TEXTURE_RADIUS,GALAXY_TEXTURE_RADIUS*2,GALAXY_TEXTURE_RADIUS*2)
   if((cameraMotion||focusMotion)&&!reduced.matches){
    ctx.drawImage(river.motionPlate,-GALAXY_TEXTURE_RADIUS,-GALAXY_TEXTURE_RADIUS,GALAXY_TEXTURE_RADIUS*2,GALAXY_TEXTURE_RADIUS*2)
   }else for(const track of river.tracks){
    ctx.strokeStyle=track.tint;ctx.lineWidth=track.width;ctx.stroke(track.shape)
   }
   drawRiverFlow(ctx,river.flows,reduced.matches?0:elapsed)
   ctx.restore()
  }
  for(const [clusterIndex,cluster] of clusters.entries()){
   const screenRadius=cluster.radius*camera.scale
   if(cluster.screenY+screenRadius<0||cluster.screenY-screenRadius>height||cluster.screenX+screenRadius<0||cluster.screenX-screenRadius>width)continue
   if(pointer&&box){const x=pointer.x-box.left,y=pointer.y-box.top;cluster.entry.classList.toggle('is-hovered',((x-cluster.screenX)/screenRadius)**2+((y-cluster.screenY)/(screenRadius*.72))**2<1)}
   const active=cluster.entry.classList.contains('is-hovered')||Boolean(focused&&cluster.entry.contains(focused))
   cluster.hover=active?(cluster.hover||now):0
   cluster.scale=reduced.matches?(active?1.035:1):cluster.scale+((active?1.035:1)-cluster.scale)*(1-Math.exp(-delta/.28))
   ctx.save();ctx.translate(cluster.x,cluster.y);ctx.scale(cluster.scale,cluster.scale)
   for(const [index,point] of cluster.stars.entries()){
    const twinkle=reduced.matches ? .95 : .8+.18*Math.sin(elapsed/point.period*Math.PI*2+point.phase)
    const enter=reduced.matches?1:Math.min(1,Math.max(0,(elapsed-Math.min(clusterIndex*.025,.5)-.1-index%9*.065)/.65))
    const enhanced=active?(reduced.matches?1:Math.min(1,Math.max(0,(now-cluster.hover)/650-index/Math.max(1,cluster.stars.length)*.7))):0
    ctx.globalAlpha=enter*Math.min(1,twinkle+enhanced*.35)
    const brilliance=(1+Math.cos(point.phase))/2
    const radius=2.5+brilliance**4*1.1+enhanced*.5
    const position=reduced.matches?point:tagStarMotion(point,cluster.radius,flowTime)
    ctx.save();ctx.translate(position.x,position.y);ctx.rotate(.22*Math.sin(point.phase))
    ctx.scale(radius,radius)
    const tone=starTones[toneIndex[types.get(point.id)??"article"]]
    const haloScale=.68+.32*brilliance
    ctx.save()
    ctx.scale(haloScale,haloScale)
    ctx.globalAlpha*=.65+.35*Math.min(1,brilliance/.85)**2
    ctx.fillStyle=tone.halo
    ctx.fillRect(-2.8,-2.8,5.6,5.6)
    ctx.restore()
    ctx.fillStyle=tone.tint
    if(brilliance>.85)ctx.fill(starShape)
    else {ctx.beginPath();ctx.arc(0,0,.63,0,Math.PI*2);ctx.fill()}
    ctx.fillStyle=light?"#fffaf1":"#f6faff";ctx.beginPath();ctx.arc(0,0,.22+brilliance*.08,0,Math.PI*2);ctx.fill()
    ctx.restore()
   }
   ctx.restore()
  }
  ctx.restore()
  // Open the expanding panel only after its source label reached the final view.
  if(cameraArrived){panelOpen=true;cameraArrived()}
  if(!panelOpen&&!frame&&stageVisible&&(!reduced.matches||wheelAngle!==0||focusMotion||cameraMotion))frame=requestAnimationFrame(paint)
 }
 function requestPaint(){if(!panelOpen&&!disposed&&!document.hidden&&!frame)frame=requestAnimationFrame(paint)}
 const focus=(tag:string,arrived?:()=>void,zoomIn=false)=>{
  const cluster=clusters.find(cluster=>cluster.tag===tag);if(!cluster)return
  lastFlow=performance.now();panelOpen=false;wheelAngle=0;inertiaVelocity=0
  const from=flowTime*angularSpeed+rotationOffset,target=tagFocusAngle(from,cluster.phase)
  const duration=.38+.48*Math.sqrt(Math.abs(target-from)/Math.PI)
  if(zoomIn){
   inspecting=tag
   cameraMotion={from:{...camera},tag,angle:target,elapsed:0,duration,arrived}
  }
  if(reduced.matches||Math.abs(target-from)<.001){
   focusMotion=undefined;rotationOffset=target-flowTime*angularSpeed;positionClusters();if(!zoomIn)arrived?.()
  }else focusMotion={from,target,elapsed:0,duration,arrived:zoomIn?undefined:arrived}
  requestPaint()
 }
 const queueResize=()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(rebuild,120)}
 const resize=new ResizeObserver(()=>{if(stage.clientWidth!==width||stage.clientHeight!==height)queueResize()});resize.observe(stage)
 const sceneObserver=new IntersectionObserver(items=>{stageVisible=items[0]?.isIntersecting??false;if(!stageVisible)lastFlow=0;requestPaint()});sceneObserver.observe(stage)
 window.addEventListener('resize',queueResize,{signal})
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;lastFlow=0}else requestPaint()},{signal})
 document.addEventListener('themechange',rebuild,{signal})
 reduced.addEventListener('change',()=>{cancelAnimationFrame(frame);frame=0;requestPaint()},{signal})
 stage.addEventListener('wheel',event=>{
  // Leave browser zoom and horizontal trackpad gestures untouched.
  if(event.ctrlKey||!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return
  if(event.cancelable)event.preventDefault()
  if(inspecting)resetFocus()
  const pixels=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?height:1)
  focusMotion=undefined;inertiaVelocity=0
  wheelAngle+=Math.max(-height,Math.min(height,pixels))/galaxy.outerRadius
  requestPaint()
 },{signal,passive:false})
 bindTagOrbitDrag(stage,signal,{
 start(id,x,y){
  if(inspecting)resetFocus()
  drag={id,x,y,lastX:x,lastY:y,lastTime:performance.now(),velocity:0,active:false}
  focusMotion=undefined;inertiaVelocity=0;wheelAngle=0;suppressClick=false
 },
 move(id,x,y,threshold){
  if(!drag||id!==drag.id)return false
  if(!drag.active&&Math.hypot(x-drag.x,y-drag.y)<threshold)return false
  if(!drag.active){drag.active=true;wheelAngle=0;stage.classList.add('is-dragging')}
  const box=stage.getBoundingClientRect(),centerX=box.left+galaxy.centerX,centerY=box.top+galaxy.centerY
  const previous=Math.atan2(drag.lastY-centerY,drag.lastX-centerX)
  const current=Math.atan2(y-centerY,x-centerX)
  const movement=Math.atan2(Math.sin(current-previous),Math.cos(current-previous)),now=performance.now()
  const seconds=Math.max(.008,(now-drag.lastTime)/1000)
  const velocity=Math.max(-1.8,Math.min(1.8,movement/seconds))
  drag.velocity=seconds>.12?velocity:drag.velocity*.45+velocity*.55
  drag.lastTime=now;rotationOffset+=movement
  drag.lastX=x;drag.lastY=y;requestPaint();return true
 },
 end(id,inertia){
  if(!drag||drag.id!==id)return
  inertiaVelocity=drag.active&&inertia&&!reduced.matches&&performance.now()-drag.lastTime<100?drag.velocity:0
  suppressClick=drag.active;drag=undefined;stage.classList.remove('is-dragging');requestPaint()
 }
 })
 stage.addEventListener('dragstart',event=>event.preventDefault(),{signal})
 stage.addEventListener('click',event=>{
  if(!suppressClick)return
  suppressClick=false;event.preventDefault();event.stopImmediatePropagation()
 },{signal,capture:true})
 stage.addEventListener('pointermove',event=>{if(event.pointerType!=='touch'){pointer={x:event.clientX,y:event.clientY};requestPaint()}},{signal,passive:true})
 stage.addEventListener('pointerleave',()=>{pointer=undefined;for(const cluster of clusters)cluster.entry.classList.remove('is-hovered');requestPaint()},{signal})
 stage.addEventListener('focusin',event=>{
  const entry=event.target instanceof Element?event.target.closest<HTMLElement>('[data-tag-name]'):null
  const cluster=clusters.find(cluster=>cluster.entry===entry)
  if(cluster&&(cluster.screenY<30||cluster.screenY>height-30||cluster.screenX<30||cluster.screenX>width-30))focus(cluster.tag)
  requestPaint()
 },{signal})
 rebuild()
 return {focus,resetFocus,dispose:()=>{disposed=true;lifecycle.abort();resize.disconnect();sceneObserver.disconnect();cancelAnimationFrame(frame);clearTimeout(resizeTimer);freeTextures();canvas.width=canvas.height=0}}
}
