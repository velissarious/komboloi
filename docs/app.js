"use strict";
const canvas = document.querySelector("#beads");
const ctx = canvas.getContext("2d", {alpha:false});
const W=760,H=610, CX=380,CY=93,R=22, DIAM=43;
// Rotate around the middle of the complete strand, not the knot at its end.
const FLIP_Y=278, FLIP_DIAMETER=680;
const GRAVITY=690, SLIDE_DAMPING=1.85, MAX_FLIP_SPEED=12, FLIP_DAMPING=3.6;
const SCROLL_TORQUE_GAIN=.020, SCROLL_RESPONSE=18;
const MIN_BEADS=7, DEFAULT_BEADS=19, MAX_BEADS=25, BEAD_SPACING=DIAM+.3;
let N=DEFAULT_BEADS;
let mode="classic";
const beads=[];
const path=[];
const palette={
 amber:{stops:["#fff0b1","#f5b04d","#c46b1c","#83310c","#4f1b08"],dark:"#7f390b",light:"#fff0b6"},
 olive:{stops:["#fff0c4","#d7ac70","#ad783f","#76502e","#4f311d"],dark:"#593719",light:"#f7e3bb"},
 onyx:{stops:["#b5b4b8","#6b696d","#363339","#201f24","#111015"],dark:"#15141a",light:"#e4e6ed"}
};
let material="amber", soundOn=true, scale=1, offsetX=0, offsetY=0, angle=0, angularV=0, dragging=-1, grabOffset=0, target=0, lastSound=0, rotating=false, selected=Math.floor(N/2);
let lastFrame=performance.now(), physicsRemainder=0, logicalWidth=W,logicalHeight=H;
const sounds={amber:"click.wav",olive:"click-olive.wav",onyx:"click-onyx.wav"};
const soundBuffers=new Map(), soundLoading=new Set();
let audioContext=null;
const MAX_BEAD_SPEED=1700, MAX_FLICK_SPEED=1700;
let dragMotion=null, flipMotion=null, activePointer=null;
let wheelRemainder=0, wheelAngularImpulse=0;
const canvasTexture=document.createElement("canvas");
canvasTexture.width=1100;canvasTexture.height=720;
const tex=canvasTexture.getContext("2d");
function randomGenerator(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296}}
function buildWood(){
  const rnd=randomGenerator(530322), img=tex.createImageData(1100,720), p=img.data;
  for(let y=0;y<720;y++)for(let x=0;x<1100;x++){
    const warp=y+2.6*Math.sin(x*.006+y*.021)+1.2*Math.sin(x*.016+y*.010)+.4*Math.sin(x*.048+y*.064);
    const wave=5*Math.sin(warp*.058)+4*Math.sin(warp*.198)+3*Math.sin(warp*.56)+2*Math.sin(warp*1.35);
    const line= Math.sin(warp*2.7+.3*Math.sin(x*.038))>0.94?-4:0;
    const glow=13*(1-Math.hypot((x-395)/900,(y-165)/800))+2.6*(rnd()-.5);
    const b=wave+line+glow;const i=(y*1100+x)*4;
    p[i]=Math.max(0,83+b*1.56);p[i+1]=Math.max(0,43+b*.99);p[i+2]=Math.max(0,24+b*.64);p[i+3]=255;
  }
  tex.putImageData(img,0,0);
  const g=tex.createRadialGradient(420,220,10,530,350,770);
  g.addColorStop(0,"#ce905416");g.addColorStop(.63,"#0000");g.addColorStop(1,"#1709008c");tex.fillStyle=g;tex.fillRect(0,0,1100,720);
}
function cubic(p0,p1,p2,p3,t){let u=1-t;return {x:u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0],y:u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1]}}
function makePath(){
  const curves=[
    [[CX,CY],[247,112],[143,186],[160,331]],
    [[160,331],[161,478],[270,526],[CX,526]],
    [[CX,526],[490,526],[599,478],[600,331]],
    [[600,331],[617,186],[513,112],[CX,CY]]
  ];let s=0;
  curves.forEach((c,j)=>{for(let i=0;i<=100;i++){if(j&&i===0)continue;const p=cubic(...c,i/100);const prev=path.at(-1);if(prev)s+=Math.hypot(p.x-prev.x,p.y-prev.y);path.push({...p,s})}});
}
buildWood();makePath();
const length=path.at(-1).s,MIN=40,MAX=length-40;
// From a central grip, no point on a closed loop can travel farther than
// half its perimeter. Allow another 110 units for the tassel and solver
// stretch on every side, without changing the physical cord or bead size.
const SIM_SWING_DIAMETER=length+220;
// A small, damped, length-preserving deformation model. The reference loop
// is the unstressed shape; the live loop bends and stretches with bead load.
const referencePath=path.map(p=>({...p}));
const flex={bend:0,sag:0,pinch:0,bendV:0,sagV:0,pinchV:0};
const FLEX_SPRING=42,FLEX_DAMPING=10;
const FLEX_LIMIT={bend:55,sag:32,pinch:15};
function rebuildCord(){
 let total=0,previousX=0,previousY=0;
 for(let i=0;i<referencePath.length;i++){
  const p=referencePath[i],t=(p.y-CY)/(526-CY);
  const x=CX+(p.x-CX)*(1+flex.pinch*.004*Math.sin(Math.PI*t))+flex.bend*t*t;
  const y=p.y+flex.sag*t*t;
  if(i)total+=Math.hypot(x-previousX,y-previousY);
  const live=path[i]||(path[i]={});live.x=x;live.y=y;live.s=total;
  previousX=x;previousY=y;
 }
 path.length=referencePath.length;
 // Preserve the actual arc length so bead spacing, collision distances and
 // pointer coordinates continue to use the same material coordinate s.
 const correction=length/total;
 for(const p of path){p.x=CX+(p.x-CX)*correction;p.y=CY+(p.y-CY)*correction;p.s*=correction;}
 path.at(-1).s=length;
}
function resetFlex(){
 for(const key of Object.keys(flex))flex[key]=0;
 rebuildCord();
}
function updateFlex(dt){
 let loadX=0,loadY=0;
 for(const bead of beads){
  const p=at(bead.s);loadX+=p.x-CX;loadY+=p.y-CY;
 }
 const load=N/DEFAULT_BEADS,gx=Math.sin(angle),gy=Math.cos(angle);
 loadX/=N;loadY/=N;
 const targets={
   bend:clamp((gx*32+loadX*.13)*load,FLEX_LIMIT.bend),
   sag:clamp((gy*17+(loadY-235)*.075)*load,FLEX_LIMIT.sag),
   pinch:clamp((-gy*6+Math.abs(loadX)*.045)*load,FLEX_LIMIT.pinch)
 };
 let moved=false;
 for(const key of ["bend","sag","pinch"]){
  const v=key+"V",old=flex[key];
  flex[v]+=(FLEX_SPRING*(targets[key]-old)-FLEX_DAMPING*flex[v])*dt;
  flex[key]=clamp(old+flex[v]*dt,FLEX_LIMIT[key]);
  if(Math.abs(flex[key]-old)>1e-5)moved=true;
 }
 if(moved)rebuildCord();
}

function at(s){
 s=Math.max(0,Math.min(length,s));let lo=0,hi=path.length-1;
 while(hi-lo>1){let m=(lo+hi)>>1;if(path[m].s<s)lo=m;else hi=m}
 const a=path[lo],b=path[hi],t=(s-a.s)/(b.s-a.s||1);
 return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,t:Math.atan2(b.y-a.y,b.x-a.x)};
}
// A virtual fingertip pinches one material coordinate of the cord.
// The number of beads on either side is retained until the grip is released.
const FINGER_CLEARANCE=DIAM/2+7;
let finger=null,simRope=null;
function fingerLimits(split){
 const low=split?MIN+(split-1)*DIAM+FINGER_CLEARANCE:MIN;
 const high=split<N?MAX-(N-split-1)*DIAM-FINGER_CLEARANCE:MAX;
 return {low,high};
}
function clampFingerS(value,split){
 const {low,high}=fingerLimits(split);
 return Math.max(low,Math.min(high,value));
}
function fitFingerGroup(start,end,min,max){
 if(start>end)return;
 for(let i=start;i<=end;i++){
  const lower=min+(i-start)*DIAM,upper=max-(end-i)*DIAM;
  beads[i].s=Math.max(lower,Math.min(upper,beads[i].s));
  if(i>start)beads[i].s=Math.max(beads[i].s,beads[i-1].s+DIAM);
 }
}
function fitFingerGroups(){
 if(!finger)return;
 fitFingerGroup(0,finger.split-1,MIN,finger.s-FINGER_CLEARANCE);
 fitFingerGroup(finger.split,N-1,finger.s+FINGER_CLEARANCE,MAX);
}
function clearFinger(){
 if(!finger)return;
 const pointer=finger.pointerId;
 finger=null;
 if(pointer!==null&&canvas.hasPointerCapture?.(pointer))canvas.releasePointerCapture(pointer);
}
function placeFinger(s,pointerId=null){
 clearFinger();
 let split=0;while(split<N&&beads[split].s<s)split++;
 // Snap into the small gap when the user points between tightly packed beads.
 if(split>0&&split<N){
  const gap=(beads[split-1].s+beads[split].s)/2;
  if(Math.abs(gap-s)<DIAM)s=gap;
 }
 finger={s:clampFingerS(s,split),split,pointerId};
 fitFingerGroups();
}
function moveFinger(s){
 if(!finger)return;
 finger.s=clampFingerS(s,finger.split);
 fitFingerGroups();
}
// Simulation runs continuously, including when there are no fingers.
// The closed chain has fixed material coordinates independent of its shape.
const ROPE_SEGMENTS=64, ROPE_ITERATIONS=16, ROPE_NODE_SPEED=1900;
const VIRTUAL_GRIP="virtual";
function deskPoint(e){
 const p=screenPoint(e);return {x:CX+p.x,y:FLIP_Y+p.y};
}
function rotateToDesk(p,a){
 const x=p.x-CX,y=p.y-FLIP_Y,c=Math.cos(a),s=Math.sin(a);
 return {x:CX+x*c-y*s,y:FLIP_Y+x*s+y*c};
}
function deskBounds(inset){
 return {minX:-offsetX/scale+inset,maxX:(logicalWidth-offsetX)/scale-inset,
   minY:-offsetY/scale+inset,maxY:(logicalHeight-offsetY)/scale-inset};
}
function boundPoint(p,inset){
 const b=deskBounds(inset);
 return {x:Math.max(b.minX,Math.min(b.maxX,p.x)),y:Math.max(b.minY,Math.min(b.maxY,p.y))};
}
function touchRadius(e,base,pixels){
 return e.pointerType==="touch"?Math.max(base,pixels/scale):base;
}
function simSample(s){
 const u=Math.max(0,Math.min(ROPE_SEGMENTS-1e-8,s/length*ROPE_SEGMENTS));
 const i=Math.floor(u),j=(i+1)%ROPE_SEGMENTS,t=u-i;
 const a=simRope.nodes[i],b=simRope.nodes[j];
 return {i,j,t,a,b,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
}
function ropeNodeAt(s){
 return Math.round(s/length*ROPE_SEGMENTS)%ROPE_SEGMENTS;
}
function syncSimPath(){
 const ns=simRope.nodes;
 path.length=ns.length+1;
 for(let i=0;i<ns.length;i++){
  const n=ns[i],p=path[i]||(path[i]={});p.x=n.x;p.y=n.y;p.s=n.s;
 }
 const p=path[ns.length]||(path[ns.length]={});p.x=ns[0].x;p.y=ns[0].y;p.s=length;
}
function startSimulation(){
 const nodes=Array.from({length:ROPE_SEGMENTS},(_,i)=>{
  const s=i*length/ROPE_SEGMENTS,q=rotateToDesk(at(s),angle);
  return {s,x:q.x,y:q.y,px:q.x,py:q.y,mass:.45};
 });
 simRope={nodes,grips:new Map(),actions:new Map(),contacts:new Set(),walls:new Set(),pending:0,impact:0};
 angle=0;angularV=0;wheelAngularImpulse=0;
 syncSimPath();
}
function releaseSimulationPointers(){
 if(!simRope)return;
 const ids=[...simRope.actions.keys()];
 simRope.actions.clear();simRope.grips.clear();
 for(const id of ids)if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);
}
function endSimulation(){
 if(!simRope)return;
 const ns=simRope.nodes,k=ns[0];
 let x=0,y=0;
 for(const n of ns){x+=n.x-k.x;y+=n.y-k.y;}
 const a=Math.hypot(x,y)>1?Math.atan2(y,x)-Math.PI/2:0;
 releaseSimulationPointers();simRope=null;
 angle=a;angularV=0;wheelAngularImpulse=0;resetFlex();
}
function simStops(extra=null){
 const stops=[...simRope.grips.values()].filter(g=>g.split!==null);
 if(extra)stops.push(extra);
 return stops.sort((a,b)=>a.s-b.s);
}
// Each pinned material coordinate also blocks beads from crossing it.
// A candidate gap must leave enough cord for every group already held.
function stopsFit(stops){
 let start=0,min=MIN;
 for(const g of [...stops,{split:N,s:MAX+FINGER_CLEARANCE}]){
  const count=g.split-start,max=Math.min(MAX,g.s-FINGER_CLEARANCE);
  if(count<0||(count>0&&max-min<(count-1)*DIAM-1e-6))return false;
  start=g.split;min=Math.max(MIN,g.s+FINGER_CLEARANCE);
 }
 return true;
}
function fitSimGroups(){
 let first=0,min=MIN;
 for(const g of [...simStops(),{split:N,s:MAX+FINGER_CLEARANCE}]){
  fitFingerGroup(first,g.split-1,min,Math.min(MAX,g.s-FINGER_CLEARANCE));
  first=g.split;min=Math.max(MIN,g.s+FINGER_CLEARANCE);
 }
}
function simGripCandidate(s){
 const ns=simRope.nodes,used=new Set([...simRope.grips.values()].map(g=>g.idx));
 const choices=ns.map((n,idx)=>{
  const diff=Math.abs(n.s-s);return {idx,d:Math.min(diff,length-diff)};
 }).filter(c=>!used.has(c.idx)).sort((a,b)=>a.d-b.d);
 // Prefer the nearest feasible gap. If a tight cluster cannot be pinched
 // between beads locally, hold the cord itself without adding a bead stop.
 for(const c of choices){
  if(c.d>length/ROPE_SEGMENTS*2.5)break;
  const n=ns[c.idx];let split=0;while(split<N&&beads[split].s<n.s)split++;
  const candidate={idx:c.idx,s:n.s,split};
  if(stopsFit(simStops(candidate)))return candidate;
 }
 const nearest=choices[0];
 if(!nearest||nearest.d>length/ROPE_SEGMENTS*2.5)return null;
 return {idx:nearest.idx,s:ns[nearest.idx].s,split:null};
}
function constrainedGripTarget(grip,p){
 const target=boundPoint(p,grip.idx===0?86:28);
 const others=[...simRope.grips.values()].filter(g=>g!==grip);
 const feasible=q=>others.every(g=>{
  const diff=Math.abs(grip.s-g.s),reach=Math.min(diff,length-diff)*.995;
  return Math.hypot(q.x-g.x,q.y-g.y)<=reach+1e-6;
 });
 if(feasible(target))return target;
 // Move only as far toward the finger as the fixed cord length allows.
 // Start with the existing position, and find the feasible fraction.
 let origin={x:grip.x,y:grip.y};
 if(!feasible(origin)){
  // New grips can start a fraction beyond reach due to solver tolerance.
  // Project them back into the intersection of material-reach disks.
  for(let pass=0;pass<24;pass++)for(const g of others){
   const diff=Math.abs(grip.s-g.s),reach=Math.min(diff,length-diff)*.995;
   const dx=origin.x-g.x,dy=origin.y-g.y,d=Math.hypot(dx,dy);
   if(d>reach&&d>0)origin={x:g.x+dx/d*reach,y:g.y+dy/d*reach};
  }
  origin=boundPoint(origin,grip.idx===0?86:28);
 }
 if(!feasible(origin))return origin;
 let lo=0,hi=1;
 for(let i=0;i<15;i++){
  const f=(lo+hi)/2,q={x:origin.x+(target.x-origin.x)*f,y:origin.y+(target.y-origin.y)*f};
  if(feasible(q))lo=f;else hi=f;
 }
 return {x:origin.x+(target.x-origin.x)*lo,y:origin.y+(target.y-origin.y)*lo};
}
function addSimGrip(id,s,p){
 const candidate=simGripCandidate(s);if(!candidate)return null;
 const n=simRope.nodes[candidate.idx],g={...candidate,x:n.x,y:n.y,vx:0,vy:0,time:performance.now()};
 simRope.grips.set(id,g);
 const q=constrainedGripTarget(g,n);
 g.x=q.x;g.y=q.y;g.ox=g.x-p.x;g.oy=g.y-p.y;
 fitSimGroups();return g;
}
function moveSimGrip(id,p,now){
 const g=simRope.grips.get(id);if(!g)return;
 const q=constrainedGripTarget(g,{x:p.x+g.ox,y:p.y+g.oy});
 const elapsed=Math.max(4,now-g.time);
 g.vx=g.vx*.25+clamp((q.x-g.x)*1000/elapsed,ROPE_NODE_SPEED)*.75;
 g.vy=g.vy*.25+clamp((q.y-g.y)*1000/elapsed,ROPE_NODE_SPEED)*.75;
 g.x=q.x;g.y=q.y;g.time=now;
}
function removeSimGrip(id,cancelled=false){
 const g=simRope.grips.get(id);if(!g)return;
 const n=simRope.nodes[g.idx],age=performance.now()-g.time;
 const freshness=cancelled||age>120?0:Math.max(0,1-age/140);
 n.x=g.x;n.y=g.y;n.px=g.x-g.vx*freshness/120;n.py=g.y-g.vy*freshness/120;
 simRope.grips.delete(id);
}
function toggleVirtualGrip(s,p){
 if(simRope.grips.has(VIRTUAL_GRIP)){
  removeSimGrip(VIRTUAL_GRIP,true);
  for(const [id,a] of [...simRope.actions])if(a.kind==="virtual")finishSimPointer(id,true);
 }else addSimGrip(VIRTUAL_GRIP,s,p);
}
function nearestBead(p){
 let idx=-1,dist=Infinity;
 for(let i=0;i<N;i++){
  const q=at(beads[i].s),d=Math.hypot(p.x-q.x,p.y-q.y);
  if(d<dist){idx=i;dist=d;}
 }
 return {idx,dist};
}
function simulationPointerDown(e){
 const h=simRope,p=deskPoint(e),cord=nearest(p),bead=nearestBead(p);
 const hit=cord.dist<touchRadius(e,55,32)||Math.hypot(p.x-path[0].x,p.y-path[0].y)<touchRadius(e,78,32);
 if(e.button===2&&e.pointerType!=="touch"){
  e.preventDefault();
  if(h.grips.has(VIRTUAL_GRIP)||hit){wakeAudio();toggleVirtualGrip(cord.s,p);}
  return;
 }
 if(e.button>0||h.actions.has(e.pointerId))return;
 let action;
 const virtual=h.grips.get(VIRTUAL_GRIP);
 if(e.pointerType!=="touch"&&virtual&&Math.hypot(p.x-virtual.x,p.y-virtual.y)<35){
  virtual.ox=virtual.x-p.x;virtual.oy=virtual.y-p.y;
  virtual.vx=virtual.vy=0;virtual.time=performance.now();
  action={kind:"virtual"};
 }else if(hit){
  // First touch always picks up the cord. While it is suspended, a
  // deliberate touch directly on a bead slides that bead; touching
  // exposed cord provides an independently movable second or third grip.
  const beadRadius=e.pointerType==="touch"?R*.82:39;
  const beadTaken=[...h.actions.values()].some(a=>a.kind==="bead"&&a.idx===bead.idx);
  if(h.grips.size&&bead.dist<beadRadius&&!beadTaken){
   selected=bead.idx;
   action={kind:"bead",idx:bead.idx,offset:beads[bead.idx].s-cord.s,target:beads[bead.idx].s,time:performance.now(),velocity:0};
  }else if(addSimGrip(e.pointerId,cord.s,p)){
   selected=bead.idx;action={kind:"grip"};
  }
 }
 if(!action)return;
 wakeAudio();h.actions.set(e.pointerId,action);canvas.setPointerCapture(e.pointerId);e.preventDefault();
}
function simulationPointerMove(e){
 const a=simRope.actions.get(e.pointerId);if(!a)return;
 const p=deskPoint(e),now=performance.now();
 if(a.kind==="grip"||a.kind==="virtual"){
  moveSimGrip(a.kind==="virtual"?VIRTUAL_GRIP:e.pointerId,p,now);
 }else{
  // Restrict nearest-point search to the bead's local cord neighborhood
  // so touching a crossing strand cannot teleport the bead to it.
  const b=beads[a.idx],range=180,near=nearest(p,Math.max(MIN,b.s-range),Math.min(MAX,b.s+range));
  const next=Math.max(MIN,Math.min(MAX,near.s+a.offset));
  const elapsed=Math.max(4,now-a.time);
  a.velocity=a.velocity*.25+clamp((next-a.target)*1000/elapsed,MAX_FLICK_SPEED)*.75;
  a.target=next;a.time=now;
 }
}
function finishSimPointer(id,cancelled=false){
 const h=simRope,a=h?.actions.get(id);if(!a)return;
 h.actions.delete(id);
 if(a.kind==="grip")removeSimGrip(id,cancelled);
 else if(a.kind==="virtual"){
  const g=h.grips.get(VIRTUAL_GRIP);if(g)g.vx=g.vy=0;
 }else if(!cancelled&&performance.now()-a.time<125){
  const age=performance.now()-a.time;
  beads[a.idx].v=clamp(a.velocity*1.35*Math.max(0,1-age/140),MAX_FLICK_SPEED);
 }
 if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);
}
function kickSimulation(delta){
 simRope.pending=clamp(simRope.pending+delta*3.4,ROPE_NODE_SPEED);
}
function simPinMap(){
 return new Map([...simRope.grips.values()].map(g=>[g.idx,g]));
}
// Resolve contacts at actual bead centres (rather than only at rope
// vertices). Both neighbouring vertices participate in each correction.
function projectBeadContacts(pins,dt,contacts){
 const h=simRope;let hit=0;
 for(let i=0;i<N-1;i++)for(let j=i+1;j<N;j++){
  const p=simSample(beads[i].s),q=simSample(beads[j].s),dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);
  if(d>=DIAM-1)continue;
  const key=i+":"+j;
  const nx=d>.001?dx/d:Math.cos((i+j)*2.399),ny=d>.001?dy/d:Math.sin((i+j)*2.399);
  if(!contacts.has(key)&&!h.contacts.has(key)){
   const v=(z)=>({x:((z.a.x-z.a.px)*(1-z.t)+(z.b.x-z.b.px)*z.t)/dt,y:((z.a.y-z.a.py)*(1-z.t)+(z.b.y-z.b.py)*z.t)/dt});
   const va=v(p),vb=v(q),approach=(va.x-vb.x)*nx+(va.y-vb.y)*ny;
   if(approach>80)hit=Math.max(hit,approach);
  }
  contacts.add(key);
  const weights=new Map();
  for(const [idx,w] of [[p.i,-(1-p.t)],[p.j,-p.t],[q.i,1-q.t],[q.j,q.t]]){
   if(!pins.has(idx))weights.set(idx,(weights.get(idx)||0)+w);
  }
  let sum=0;
  for(const [idx,w] of weights)sum+=w*w/h.nodes[idx].mass;
  if(sum<1e-6)continue;
  const corr=Math.min(24,(DIAM-1-d)*.85/sum);
  for(const [idx,w] of weights){
   const n=h.nodes[idx],v=w/n.mass*corr;n.x+=nx*v;n.y+=ny*v;
  }
 }
 return hit;
}
function stepSimulation(dt){
 const h=simRope,ns=h.nodes,pins=simPinMap(),rest=length/ROPE_SEGMENTS,contacts=new Set(),walls=new Set();
 for(const n of ns)n.mass=.45;
 ns[0].mass+=1.7;
 for(const b of beads){const q=simSample(b.s);q.a.mass+=1-q.t;q.b.mass+=q.t;}
 // With no grip, the impulse rolls the resting loop about its own centre;
 // with a grip, it swings the movable cord around the selected fulcrum.
 const pivot=h.grips.values().next().value||{x:ns.reduce((s,n)=>s+n.x,0)/ns.length,y:ns.reduce((s,n)=>s+n.y,0)/ns.length};
 const kick=h.pending*(-Math.expm1(-18*dt));h.pending-=kick;let hit=0;
 const incoming=new Map();
 const resting=!pins.size&&[...h.walls].some(k=>k.endsWith(":y"));
 const motionDamping=resting?.978:.992;
 for(let i=0;i<ns.length;i++){
  const n=ns[i];if(pins.has(i))continue;
  const dx=n.x-pivot.x,dy=n.y-pivot.y,d=Math.hypot(dx,dy);
  if(kick&&d>4){const leverage=Math.min(1,d/100);n.px+=dy/d*kick*dt*leverage;n.py-=dx/d*kick*dt*leverage;}
  let vx=(n.x-n.px)*motionDamping,vy=(n.y-n.py)*motionDamping;
  const speed=Math.hypot(vx,vy),max=ROPE_NODE_SPEED*dt;if(speed>max){vx*=max/speed;vy*=max/speed;}
  n.px=n.x;n.py=n.y;n.x+=vx;n.y+=vy+GRAVITY*1.2*dt*dt;
  incoming.set(i,{vx:vx/dt,vy:vy/dt+GRAVITY*1.2*dt});
 }
 for(let pass=0;pass<ROPE_ITERATIONS;pass++){
  for(const [idx,g] of pins){ns[idx].x=g.x;ns[idx].y=g.y;}
  for(let k=0;k<ns.length;k++){
   const i=pass%2?k:ns.length-1-k,j=(i+1)%ns.length,a=ns[i],b=ns[j];
   const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.0001;
   const wa=pins.has(i)?0:1/a.mass,wb=pins.has(j)?0:1/b.mass,sum=wa+wb;
   if(!sum)continue;
   const correction=(d-rest)/d;
   a.x+=dx*correction*wa/sum;a.y+=dy*correction*wa/sum;
   b.x-=dx*correction*wb/sum;b.y-=dy*correction*wb/sum;
  }
  if(pass%2===0)hit=Math.max(hit,projectBeadContacts(pins,dt,contacts));
  for(let i=0;i<ns.length;i++){
   if(pins.has(i))continue;
   const n=ns[i],p=boundPoint(n,i===0?86:28);
   if(p.x!==n.x){const k=i+":x";if(!h.walls.has(k))hit=Math.max(hit,Math.abs(incoming.get(i).vx));walls.add(k);n.x=p.x;n.px=n.x;}
   if(p.y!==n.y){
    const k=i+":y";if(!h.walls.has(k))hit=Math.max(hit,Math.abs(incoming.get(i).vy));walls.add(k);n.y=p.y;n.py=n.y;
    // The lower edge acts like a floor, with tangential friction.
    n.px=n.x-(n.x-n.px)*.72;
   }
  }
 }
 for(const [idx,g] of pins){ns[idx].x=ns[idx].px=g.x;ns[idx].y=ns[idx].py=g.y;}
 h.contacts=contacts;h.walls=walls;h.impact=hit;syncSimPath();
}
function reset(){
 clearFinger();releaseSimulationPointers();simRope=null;resetFlex();beads.length=0; const center=length/2;
 for(let i=0;i<N;i++)beads.push({s:center+(i-(N-1)/2)*BEAD_SPACING,v:0,seed:i*517+11});
 cancelGesture();angularV=0;wheelAngularImpulse=0;angle=0;selected=Math.floor(N/2);wheelRemainder=0;
 if(mode==="simulation")startSimulation();
}
reset();

// Keep the current strand and its momentum when the slider is adjusted.
// Add on the side with more spare cord; remove from the more crowded side.
function freeBeadSeed(){
 const used=new Set(beads.map(b=>b.seed));
 for(let i=0;i<MAX_BEADS;i++){
  const seed=i*517+11;if(!used.has(seed))return seed;
 }
 return 11;
}
function fitBeadsToCord(){
 const available=MAX-MIN;
 // Correct any compressions left by a recent impact before resizing.
 for(let i=1;i<beads.length;i++)beads[i].s=Math.max(beads[i].s,beads[i-1].s+BEAD_SPACING);
 const first=beads[0].s,last=beads.at(-1).s;
 if(last-first>available){
  const half=(beads.length-1)*BEAD_SPACING/2;
  const center=Math.max(MIN+half,Math.min(MAX-half,(first+last)/2));
  beads.forEach((b,i)=>{b.s=center-half+i*BEAD_SPACING});
 }else{
  const offset=first<MIN?MIN-first:last>MAX?MAX-last:0;
  if(offset)beads.forEach(b=>b.s+=offset);
 }
}
function setBeadCount(value){
 const numeric=Number(value);
 if(!Number.isFinite(numeric))return N;
 const count=Math.max(MIN_BEADS,Math.min(MAX_BEADS,Math.round(numeric)));
 if(count===N)return N;
 clearFinger();releaseSimulationPointers();cancelGesture();
 while(beads.length>count){
  const leftRoom=beads[0].s-MIN,rightRoom=MAX-beads.at(-1).s;
  if(leftRoom<rightRoom)beads.shift();else beads.pop();
 }
 while(beads.length<count){
  const first=beads[0],last=beads.at(-1),seed=freeBeadSeed();
  if(first.s-MIN>MAX-last.s)beads.unshift({s:first.s-BEAD_SPACING,v:first.v,seed});
  else beads.push({s:last.s+BEAD_SPACING,v:last.v,seed});
 }
 N=count;
 fitBeadsToCord();
 selected=Math.floor(N/2);
 return N;
}

function nearest(p,minS=0,maxS=length){
 let best=0,dist=Infinity;
 for(let i=0;i<path.length-1;i++){const a=path[i],b=path[i+1],dx=b.x-a.x,dy=b.y-a.y;
 if(b.s<minS||a.s>maxS)continue;
 const low=Math.max(0,(minS-a.s)/(b.s-a.s)),high=Math.min(1,(maxS-a.s)/(b.s-a.s));
 const t=Math.max(low,Math.min(high,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
 const d=(a.x+t*dx-p.x)**2+(a.y+t*dy-p.y)**2;
 if(d<dist){dist=d;best=a.s+t*(b.s-a.s)}}
 return {s:best,dist:Math.sqrt(dist)};
}
function resize(){
 const box=canvas.getBoundingClientRect(), dpr=Math.min(window.devicePixelRatio||1,2.5);
 if(simRope&&(box.width!==logicalWidth||box.height!==logicalHeight))releaseSimulationPointers();
 canvas.width=Math.max(1,Math.round(box.width*dpr));canvas.height=Math.max(1,Math.round(box.height*dpr));
 logicalWidth=box.width;logicalHeight=box.height;
 const effectiveWidth=mode==="simulation"?SIM_SWING_DIAMETER:box.width<560?FLIP_DIAMETER:W;
 const effectiveHeight=mode==="simulation"?SIM_SWING_DIAMETER:FLIP_DIAMETER;
 scale=Math.max(.001,Math.min(box.width/effectiveWidth,box.height/effectiveHeight));
 offsetX=box.width/2-CX*scale;offsetY=box.height/2-FLIP_Y*scale;
 ctx.setTransform(dpr,0,0,dpr,0,0);
}
new ResizeObserver(resize).observe(canvas);resize();
function screenPoint(e){
 const b=canvas.getBoundingClientRect();
 return {x:(e.clientX-b.left-offsetX)/scale-CX,y:(e.clientY-b.top-offsetY)/scale-FLIP_Y};
}
function worldPoint(e){
 const {x,y}=screenPoint(e),c=Math.cos(angle),s=Math.sin(angle);
 return {x:CX+x*c+y*s,y:FLIP_Y-x*s+y*c};
}
function clamp(value,limit){return Math.max(-limit,Math.min(limit,value))}
function beginFlipMotion(p,now){
 angularV=0;wheelAngularImpulse=0;
 flipMotion={last:Math.atan2(p.y,p.x),time:now,velocity:0};
}
function trackFlipMotion(p,now){
 if(!flipMotion)return;
 // Near the pivot, the angle is undefined; wait until the pointer leaves it.
 if(Math.hypot(p.x,p.y)<22){flipMotion.last=null;flipMotion.velocity=0;flipMotion.time=now;return;}
 const next=Math.atan2(p.y,p.x);
 if(flipMotion.last!==null){
   // Unwrap across ±π: every complete turn is preserved in either direction.
   const delta=Math.atan2(Math.sin(next-flipMotion.last),Math.cos(next-flipMotion.last));
   angle+=delta;
   const elapsed=Math.max(4,now-flipMotion.time);
   flipMotion.velocity=flipMotion.velocity*.25+clamp(delta*1000/elapsed,MAX_FLIP_SPEED)*.75;
 }
 flipMotion.last=next;flipMotion.time=now;
}
function finishFlipMotion(now,cancelled=false){
 if(!flipMotion)return;
 const age=now-flipMotion.time;
 angularV=cancelled||age>120?0:clamp(flipMotion.velocity*Math.max(0,1-age/140),MAX_FLIP_SPEED);
 flipMotion=null;
}
function cancelGesture(){
 const pointer=activePointer;
 activePointer=null;dragging=-1;rotating=false;dragMotion=null;flipMotion=null;
 if(pointer!==null&&canvas.hasPointerCapture?.(pointer))canvas.releasePointerCapture(pointer);
}
function wakeAudio(){
 if(!soundOn)return;
 const Audio=window.AudioContext||window.webkitAudioContext;
 if(!Audio)return;
 // Click or touch to unlock audio if a browser disallows wheel-only activation.
 if(!audioContext && navigator.userActivation && !navigator.userActivation.hasBeenActive)return;
 audioContext ||= new Audio();
 if(audioContext.state==="suspended" && (!navigator.userActivation||navigator.userActivation.isActive))audioContext.resume().catch(()=>{});
 for(const [name,file] of Object.entries(sounds)){
   if(soundBuffers.has(name)||soundLoading.has(name))continue;
   soundLoading.add(name);
   fetch(file).then(r=>{if(!r.ok)throw Error();return r.arrayBuffer()})
     .then(b=>audioContext.decodeAudioData(b)).then(b=>soundBuffers.set(name,b))
     .catch(()=>{}).finally(()=>soundLoading.delete(name));
 }
}
function click(power=1){
 const buffer=soundBuffers.get(material);
 if(!soundOn||!buffer||!audioContext||audioContext.state!=="running")return;
 // Throttle rapid contact chatter, but keep naturally close impacts distinct.
 const n=performance.now();if(n-lastSound<32)return;lastSound=n;
 const src=audioContext.createBufferSource(), gain=audioContext.createGain();
 src.buffer=buffer;src.playbackRate.value=.95+Math.random()*.10;
 gain.gain.value=.18+Math.max(0,Math.min(1,power))*.52;
 src.connect(gain);gain.connect(audioContext.destination);src.start();
}
function beginDragMotion(value,now){
 dragMotion={target:value,time:now,velocity:0};
}
function trackDragMotion(value,now){
 if(!dragMotion)return;
 const elapsed=Math.max(4,now-dragMotion.time);
 const measured=Math.max(-MAX_FLICK_SPEED,Math.min(MAX_FLICK_SPEED,(value-dragMotion.target)*1000/elapsed));
 // Track the latest mouse gesture, not the lagging spring position.
 dragMotion.velocity=dragMotion.velocity*.25+measured*.75;
 dragMotion.target=value;dragMotion.time=now;
}
function finishDragMotion(now,cancelled=false){
 if(dragging>=0 && dragMotion && !cancelled){
   const age=now-dragMotion.time;
   if(age<=125 && Math.abs(dragMotion.velocity)>100){
     const freshness=Math.max(0,1-age/140);
     const flick=dragMotion.velocity*1.35*freshness;
     const bead=beads[dragging];
     if(Math.sign(flick)!==Math.sign(bead.v)||Math.abs(flick)>Math.abs(bead.v)){
       bead.v=Math.max(-MAX_BEAD_SPEED,Math.min(MAX_BEAD_SPEED,flick));
     }
   }
 }
 dragMotion=null;
}

function pointerDown(e){
 if(simRope){simulationPointerDown(e);return;}
 // A second touch restrains beads with a screen-space hit radius, even
 // when the cord is drawn small. Only a mouse grip gets a fake fingertip.
 if(e.pointerType==="touch"&&!e.isPrimary&&activePointer!==null){
  if(finger===null){
   const cord=nearest(worldPoint(e));
   if(cord.dist<touchRadius(e,50,32)){placeFinger(cord.s,e.pointerId);canvas.setPointerCapture(e.pointerId);e.preventDefault();}
  }
  return;
 }
 if(e.button===2&&e.pointerType!=="touch"){
  e.preventDefault();
  if(finger)clearFinger();
  else{
   const cord=nearest(worldPoint(e));
   if(cord.dist<50){wakeAudio();placeFinger(cord.s);}
  }
  return;
 }
 if((!e.isPrimary&&e.pointerType!=="touch")||e.button>0||activePointer!==null||e.pointerId===finger?.pointerId)return;
 wakeAudio();
 const p=worldPoint(e);let distance=Infinity,idx=-1;
 for(let i=0;i<N;i++){const q=at(beads[i].s),d=Math.hypot(p.x-q.x,p.y-q.y);if(d<distance){distance=d;idx=i}}
 const cord=nearest(p);
 const knot=Math.hypot(p.x-CX,p.y-CY)<55||(Math.abs(p.x-CX)<30&&p.y>=CY-95&&p.y<CY);
 // The shield/tassel and exposed cord rotate the whole strand; beads still slide.
 if(knot||(distance>=touchRadius(e,56,19)&&cord.dist<touchRadius(e,24,28))){
   rotating=true;beginFlipMotion(screenPoint(e),performance.now());
 }else if(distance<touchRadius(e,56,26)){
   angularV=0;wheelAngularImpulse=0;dragging=idx;selected=idx;grabOffset=beads[idx].s-cord.s;target=beads[idx].s;beginDragMotion(target,performance.now());
 }else return;
 activePointer=e.pointerId;
 canvas.setPointerCapture(e.pointerId);e.preventDefault();
}
function pointerMove(e){
 if(simRope){simulationPointerMove(e);return;}
 if(finger&&e.pointerId===finger.pointerId){
  const cord=nearest(worldPoint(e));
  if(cord.dist<touchRadius(e,75,38))moveFinger(cord.s);
  return;
 }
 if(e.pointerId!==activePointer)return;
 if(rotating){trackFlipMotion(screenPoint(e),performance.now());return;}
 if(dragging<0)return;
 const p=worldPoint(e);
 target=Math.max(MIN,Math.min(MAX,nearest(p).s+grabOffset));
 trackDragMotion(target,performance.now());
}
function release(e){
 if(simRope){finishSimPointer(e.pointerId,e.type==="pointercancel");return;}
 if(finger&&e.pointerId===finger.pointerId){clearFinger();return;}
 if(e.pointerId!==activePointer)return;
 const cancelled=e.type==="pointercancel";
 if(rotating)finishFlipMotion(performance.now(),cancelled);
 else finishDragMotion(performance.now(),cancelled);
 cancelGesture();
}
canvas.addEventListener("pointerdown",pointerDown);canvas.addEventListener("pointermove",pointerMove);
canvas.addEventListener("pointerup",release);canvas.addEventListener("pointercancel",release);
canvas.addEventListener("lostpointercapture",e=>{
 if(finger&&e.pointerId===finger.pointerId){clearFinger();return;}
 if(simRope){finishSimPointer(e.pointerId,true);return;}
 if(e.pointerId===activePointer){angularV=0;cancelGesture();}
});
canvas.addEventListener("contextmenu",e=>e.preventDefault());

// Scroll by itself turns the complete loop. Holding the middle mouse button
// temporarily switches to the original bead-sliding gesture.
let middleHeld=false;
canvas.addEventListener("mousedown",e=>{
 if(e.button===1){middleHeld=true;angularV=0;wheelAngularImpulse=0;e.preventDefault();}
});
canvas.addEventListener("auxclick",e=>{if(e.button===1)e.preventDefault();});
window.addEventListener("mouseup",e=>{if(e.button===1)middleHeld=false;});
window.addEventListener("blur",()=>{middleHeld=false;if(simRope)releaseSimulationPointers();else{clearFinger();cancelGesture();}});
window.addEventListener("pointercancel",e=>{if(e.pointerType==="mouse")middleHeld=false;});

// Normalize discrete mouse wheels (pixels/lines/pages) and smooth trackpads.
// Impulses are bounded; gravity and bead collisions still govern the movement.
function spinWheel(e){
 if(e.ctrlKey||e.metaKey||!e.deltaY||!Number.isFinite(e.deltaY))return;
 e.preventDefault();
 if(dragging!==-1||rotating||[...simRope?.actions.values()||[]].some(a=>a.kind==="bead"))return;
 const pixels=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?100:1);
 const delta=Math.max(-260,Math.min(260,pixels));
 wakeAudio();
 // Some browsers omit pressed-button state on WheelEvent; remember the
 // middle button from mousedown until mouseup anywhere in the window.
 if(!middleHeld&&!(e.buttons&4)){
  if(simRope){kickSimulation(delta);wheelRemainder=0;return;}
  // A notched mouse supplies discrete events, but the loop must not jump.
  // Queue a bounded angular impulse and feed it into the fixed-step simulation.
  wheelAngularImpulse=clamp(angularV+wheelAngularImpulse+delta*SCROLL_TORQUE_GAIN,MAX_FLIP_SPEED)-angularV;
  wheelRemainder=0;
  return;
 }
 angularV=0;wheelAngularImpulse=0;if(simRope)simRope.pending=0; // Slide beads, rather than kicking the held arm.
 const impulse=delta*3.1;
 for(const bead of beads)bead.v=Math.max(-1100,Math.min(1100,bead.v+impulse));
 // A short tactile click per detent; fine trackpad events accumulate.
 if(Math.sign(wheelRemainder)!==Math.sign(delta))wheelRemainder=0;
 wheelRemainder+=delta;
 if(Math.abs(wheelRemainder)>=80){
   click(Math.min(1,Math.abs(delta)/100));
   wheelRemainder%=80;
 }
}
canvas.addEventListener("wheel",spinWheel,{passive:false});

canvas.addEventListener("keydown",e=>{
 if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(e.key)){
  e.preventDefault();wakeAudio();
  const direction=e.key==="ArrowLeft"||e.key==="ArrowUp"?-1:1;
  beads[selected].v+=direction*400;
  if(e.key===" ") selected=(selected+1)%N;
 }else if(e.key.toLowerCase()==="q"||e.key.toLowerCase()==="e"){
  e.preventDefault();if(activePointer===null){const dir=e.key.toLowerCase()==="q"?-1:1;if(simRope)kickSimulation(dir*100);else{angle+=dir*Math.PI/12;angularV=0;wheelAngularImpulse=0;}}
 }else if(e.key.toLowerCase()==="f"){
  e.preventDefault();if(simRope){const s=beads[selected].s+DIAM/2;toggleVirtualGrip(s,at(s));}else if(finger)clearFinger();else placeFinger(beads[selected].s+DIAM/2);
 }else if(e.key==="Escape"){clearFinger();releaseSimulationPointers();e.preventDefault();}
 else if(e.key==="Home"){reset();e.preventDefault();}
});
// Compute a small gravity torque about the held loop's rotation point.
// The knot is heavier than a single bead. Beads transfer their weight
// as they move, so the equilibrium follows load rather than angle zero.
const KNOT_MASS=1.7,BALANCE_STRENGTH=.46,MAX_BALANCE_ACCEL=2.2;
function balanceAcceleration(){
 let mx=0,my=KNOT_MASS*(CY-FLIP_Y),inertia=KNOT_MASS*(CY-FLIP_Y)**2;
 for(const bead of beads){
  const p=at(bead.s),x=p.x-CX,y=p.y-FLIP_Y;
  mx+=x;my+=y;inertia+=x*x+y*y;
 }
 // Approximate the lightweight cord's own mass by sampling its arc length.
 const cordMass=.8/12;
 for(let i=0;i<12;i++){
  const p=at(length*(i+.5)/12),x=p.x-CX,y=p.y-FLIP_Y;
  mx+=cordMass*x;my+=cordMass*y;inertia+=cordMass*(x*x+y*y);
 }
 const worldLever=mx*Math.cos(angle)-my*Math.sin(angle);
 return clamp(BALANCE_STRENGTH*GRAVITY*worldLever/Math.max(1,inertia),MAX_BALANCE_ACCEL);
}
function step(dt){
 // Let the free loop settle with its shifting centre of mass. Deliberate
 // scrolling takes priority, and holding the loop or beads steadies it.
 if(!simRope&&!rotating&&dragging<0&&!middleHeld){
  // Exponentially spread each wheel detent over multiple simulation steps.
  // Closely spaced detents blend together rather than snapping to new angles.
  const delivered=wheelAngularImpulse*(-Math.expm1(-SCROLL_RESPONSE*dt));
  wheelAngularImpulse-=delivered;
  const torque=Math.abs(wheelAngularImpulse)>.035?0:balanceAcceleration();
  angularV=clamp(angularV+delivered+torque*dt,MAX_FLIP_SPEED);
  angle+=angularV*dt;
  angularV*=Math.exp(-FLIP_DAMPING*dt);
  if(Math.abs(angularV)<.001&&Math.abs(wheelAngularImpulse)<.001&&Math.abs(torque)<.005){
   angularV=0;wheelAngularImpulse=0;
  }
 }
 if(!simRope)updateFlex(dt);
 const stops=simRope?simStops():finger?[finger]:[];
 const blocked=new Set(stops.map(g=>g.split));
 const simDrags=new Map();if(simRope)for(const a of simRope.actions.values())if(a.kind==="bead")simDrags.set(a.idx,a.target);
 for(let i=0;i<N;i++){
  const b=beads[i],q=at(b.s);
  if(i===dragging||simDrags.has(i)){
    const force=((simDrags.get(i)??target)-b.s)*170; b.v+=(force-b.v*17)*dt;
  }else{
    // Floor friction is added only in Simulation; Classic's familiar
    // sliding speed remains unchanged.
    const floorDrag=simRope&&!simRope.grips.size&&q.y>deskBounds(28).maxY-48?5:0;
    b.v+=(Math.sin(q.t+angle)*GRAVITY-b.v*(SLIDE_DAMPING+floorDrag))*dt;
  }
  b.v=Math.max(-MAX_BEAD_SPEED,Math.min(MAX_BEAD_SPEED,b.v));b.s+=b.v*dt;
 }
 let hit=0;
 for(let pass=0;pass<6;pass++){
  if(beads[0].s<MIN){hit=Math.max(hit,Math.abs(beads[0].v));beads[0].s=MIN;beads[0].v=Math.abs(beads[0].v)*.1;}
  if(beads[N-1].s>MAX){hit=Math.max(hit,Math.abs(beads[N-1].v));beads[N-1].s=MAX;beads[N-1].v=-Math.abs(beads[N-1].v)*.1;}
  for(const stop of stops){
   const left=beads[stop.split-1],right=beads[stop.split];
   if(left&&left.s>stop.s-FINGER_CLEARANCE){
    if(left.v>0){hit=Math.max(hit,left.v);left.v=-left.v*.1;}
    left.s=stop.s-FINGER_CLEARANCE;
   }
   if(right&&right.s<stop.s+FINGER_CLEARANCE){
    if(right.v<0){hit=Math.max(hit,-right.v);right.v=-right.v*.1;}
    right.s=stop.s+FINGER_CLEARANCE;
   }
  }
  for(let i=0;i<N-1;i++){
   if(blocked.has(i+1))continue;
   let a=beads[i],b=beads[i+1],gap=b.s-a.s;
   if(gap<DIAM){
    const overlap=DIAM-gap;
    const aw=i===dragging||simDrags.has(i)?.18:(i+1===dragging||simDrags.has(i+1)?.82:.5);
    a.s-=overlap*aw;b.s+=overlap*(1-aw);
    const approach=a.v-b.v;
    if(approach>0){if(pass===0)hit=Math.max(hit,approach);a.v-=approach*.55;b.v+=approach*.55;}
   }
  }
 }
 if(finger)fitFingerGroups();
 if(simRope){fitSimGroups();stepSimulation(dt);hit=Math.max(hit,simRope.impact);}
 if(hit>105)click(Math.min(1,hit/800));
}
function drawCord(){
 ctx.save();
 ctx.lineCap="round";ctx.lineJoin="round";
 function trace(){ctx.beginPath();for(let i=0;i<path.length;i++){const p=path[i];i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)}}
 trace();ctx.strokeStyle="#1a0d08a0";ctx.lineWidth=7;ctx.shadowColor="#150800bb";ctx.shadowBlur=4;ctx.shadowOffsetX=3;ctx.shadowOffsetY=3;ctx.stroke();
 ctx.shadowColor="transparent";trace();ctx.lineWidth=4.2;ctx.strokeStyle="#b49b69";ctx.stroke();
 trace();ctx.strokeStyle="#e9cd948b";ctx.lineWidth=1.5;ctx.stroke();
 ctx.setLineDash([1,4]);trace();ctx.lineWidth=3.1;ctx.strokeStyle="#5c472b83";ctx.stroke();ctx.restore();
}
const sprites=new Map();
function makeSprite(mat,seed){
 const size=120, out=document.createElement("canvas");out.width=out.height=size;let c=out.getContext("2d");c.translate(60,60);
 const rnd=randomGenerator(seed),p=palette[mat],rx=45,ry=48;
 c.beginPath();c.ellipse(0,0,rx,ry,0,0,Math.PI*2);c.save();c.clip();
 const g=c.createRadialGradient(-16,-25,0,1,1,57);
 [0,.16,.41,.76,1].forEach((v,i)=>g.addColorStop(v,p.stops[i]));c.fillStyle=g;c.fillRect(-60,-60,120,120);
 if(mat==="amber"){
  for(let i=0;i<72;i++){const x=(rnd()-.5)*95,y=(rnd()-.5)*100,r=rnd()*8+.4;
   c.fillStyle=i%3===0?"#ffe09b44":"#7d2f0b22";c.beginPath();c.ellipse(x,y,r,r*(.2+rnd()*.8),rnd()*6,0,Math.PI*2);c.fill();
  }
  for(let i=0;i<5;i++){const x=(rnd()-.5)*75,y=(rnd()-.5)*74;c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x+10,y-9,x-8,y+12,x+16,y+18);c.strokeStyle=i%2?"#fcd8806c":"#78330760";c.lineWidth=.85;c.stroke();}
 }else if(mat==="olive"){
  for(let i=-65;i<65;i+=3){c.beginPath();c.moveTo(-60,i);c.bezierCurveTo(-15,i+Math.sin(i*.15)*15,15,i-8,60,i+10);c.strokeStyle=i%2?"#56341d48":"#fae3b15b";c.lineWidth=.8+rnd()*1.5;c.stroke();}
 }else{
  c.beginPath();c.moveTo(-40,10);c.bezierCurveTo(-5,-28,5,50,45,9);c.strokeStyle="#b8b2b323";c.lineWidth=2;c.stroke();
 }
 const sheen=c.createRadialGradient(-20,-26,0,-12,-15,35);sheen.addColorStop(0,mat==="olive"?"#fff1c857":"#fff8dcbe");sheen.addColorStop(.38,"#ffffff2b");sheen.addColorStop(1,"#ffffff00");c.fillStyle=sheen;c.fillRect(-60,-60,120,120);
 c.beginPath();c.ellipse(-16,-28,10,4,-.37,0,Math.PI*2);c.fillStyle=mat==="olive"?"#fff6dc38":"#ffffff75";c.fill();
 const edge=c.createRadialGradient(0,0,29,0,0,49);edge.addColorStop(0,"#0000");edge.addColorStop(.83,"#16070026");edge.addColorStop(1,"#12060072");c.fillStyle=edge;c.fillRect(-60,-60,120,120);
 c.restore();
 c.beginPath();c.ellipse(0,0,rx,ry,0,0,Math.PI*2);c.lineWidth=1.5;c.strokeStyle="#1c0c05aa";c.stroke();
 return out;
}
function sprite(mat,seed){const k=mat+seed;if(!sprites.has(k))sprites.set(k,makeSprite(mat,seed));return sprites.get(k);}
function drawBead(b,i){
 const p=at(b.s);ctx.save();ctx.translate(p.x,p.y);
 ctx.shadowColor="#120701cf";ctx.shadowBlur=8;ctx.shadowOffsetX=4;ctx.shadowOffsetY=6;
 ctx.rotate(p.t+Math.PI/2);
 ctx.drawImage(sprite(material,b.seed),-R*1.29,-R*1.29,R*2.58,R*2.58);
 ctx.shadowColor="transparent";
 /* A small recessed hole at either end of each bead. */
 ctx.fillStyle="#2a180c8c";
 for(const sg of [-1,1]){ctx.beginPath();ctx.ellipse(0,sg*R*.94,3.8,1.7,0,0,Math.PI*2);ctx.fill();}
 ctx.restore();
}
function drawHead(){
 ctx.save();ctx.translate(CX,CY);
 ctx.shadowColor="#130702ad";ctx.shadowBlur=6;ctx.shadowOffsetX=4;ctx.shadowOffsetY=4;
 ctx.rotate(Math.PI/2);
 ctx.drawImage(sprite(material,662),-29,-34,58,68);
 ctx.shadowColor="transparent";ctx.restore();
 ctx.save();ctx.translate(CX,CY);ctx.lineCap="round";
 /* The shield is tied to a short knotted tassel. */
 ctx.strokeStyle="#251608a8";ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(0,-16);ctx.bezierCurveTo(-4,-31,2,-44,0,-55);ctx.stroke();
 ctx.strokeStyle="#c5a873";ctx.lineWidth=4.5;ctx.beginPath();ctx.moveTo(0,-16);ctx.bezierCurveTo(-4,-31,2,-44,0,-55);ctx.stroke();
 ctx.strokeStyle="#e6c790";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-1,-18);ctx.quadraticCurveTo(-3,-35,0,-54);ctx.stroke();
 let metal=ctx.createLinearGradient(-7,0,7,0);metal.addColorStop(0,"#6b4a1d");metal.addColorStop(.35,"#d4b16a");metal.addColorStop(.56,"#f0d28b");metal.addColorStop(1,"#7f5a26");
 ctx.fillStyle=metal;ctx.fillRect(-8,-57,16,13);
 for(let i=0;i<15;i++){let x=(i-7)*.9;ctx.strokeStyle=i%3===0?"#8b7044":i%3===1?"#caa96b":"#ddbf80";ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(x*.6,-58);ctx.quadraticCurveTo(x*1.1,-74,x*1.7,-88+Math.sin(i)*3);ctx.stroke();}
 ctx.restore();
}
function visibleFinger(){
 if(simRope)return simRope.grips.get(VIRTUAL_GRIP)||null;
 return finger&&finger.pointerId===null?finger:null;
}
function drawFinger(){
 const visible=visibleFinger();if(!visible)return;
 const p=at(visible.s);
 ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.t+Math.PI/2);
 ctx.shadowColor="#210e06aa";ctx.shadowBlur=6;ctx.shadowOffsetX=3;ctx.shadowOffsetY=3;
 const skin=ctx.createRadialGradient(-10,-8,2,0,1,37);
 skin.addColorStop(0,"#ffe2c2");skin.addColorStop(.52,"#dba37a");skin.addColorStop(1,"#976248");
 ctx.beginPath();ctx.ellipse(0,0,29,13,0,0,Math.PI*2);ctx.fillStyle=skin;ctx.fill();
 ctx.shadowColor="transparent";ctx.strokeStyle="#66352199";ctx.lineWidth=1.2;ctx.stroke();
 // Nail and contact crease distinguish the fingertip from another bead.
 ctx.beginPath();ctx.ellipse(-17,0,8,7.5,0,0,Math.PI*2);ctx.fillStyle="#efd0b2";ctx.fill();
 ctx.beginPath();ctx.moveTo(7,-9);ctx.quadraticCurveTo(11,0,7,9);ctx.strokeStyle="#8d513c77";ctx.stroke();
 ctx.restore();
}
function draw(){
 ctx.setTransform(canvas.width/logicalWidth,0,0,canvas.height/logicalHeight,0,0);
 ctx.drawImage(canvasTexture,0,0,logicalWidth,logicalHeight);
 ctx.save();ctx.translate(offsetX,offsetY);ctx.scale(scale,scale);
 ctx.translate(CX,FLIP_Y);ctx.rotate(angle);ctx.translate(-CX,-FLIP_Y);
 drawCord();beads.forEach(drawBead);
 if(simRope){
  // The knot is a free particle common to the two branches. Orient the
  // tassel away from the adjacent cord segments, not the old fixed knot.
  const k=path[0],a=path[1],b=path[path.length-2];
  const dx=a.x+b.x-2*k.x,dy=a.y+b.y-2*k.y;
  ctx.save();ctx.translate(k.x,k.y);ctx.rotate(Math.atan2(dy,dx)-Math.PI/2);ctx.translate(-CX,-CY);drawHead();ctx.restore();
 }else drawHead();
 drawFinger();ctx.restore();
}
function loop(now){
 physicsRemainder+=Math.min(.04,(now-lastFrame)/1000);lastFrame=now;
 while(physicsRemainder>=1/120){step(1/120);physicsRemainder-=1/120}
 draw();requestAnimationFrame(loop);
}
const cabinet=document.querySelector(".cabinet");
const modeButtons=document.querySelectorAll(".mode-button");
const modeHints={
 classic:{
  mouse:"Scroll: turn · Middle + scroll: slide · Right-click: hold",
  touch:"Drag knot to flip · Second finger holds beads",
  label:"Komboloi, Classic mode. Drag beads to slide. Drag the knot or exposed cord to flip. Scroll to turn; middle button plus scroll slides beads. Right-click or F holds beads against a virtual finger. A second touch holds the cord. Q and E turn; Escape releases the finger; Home resets."
 },
 simulation:{
  mouse:"Drag to pick up · Right-click to hold · Scroll to swing · Middle + scroll: slide",
  touch:"Touch to pick up · Extra fingers grip cord or slide beads · Release to drop",
  label:"Komboloi, Simulation mode. Touch or drag to pick up the cord; releasing drops it. Additional touches independently hold cord or slide beads. Right-click or F toggles a virtual grip. Scroll to swing; middle button plus scroll slides beads. Escape releases all grips; Home resets."
 }
};
function setMode(next){
 if(!Object.hasOwn(modeHints,next)||next===mode)return mode;
 // A mode change changes the viewport and possibly the coordinate frame.
 // End any active gestures, not the current bead positions or settings.
 clearFinger();endSimulation();cancelGesture();middleHeld=false;
 angularV=0;wheelAngularImpulse=0;wheelRemainder=0;
 mode=next;
 if(mode==="simulation")startSimulation();
 cabinet.dataset.mode=mode;
 for(const button of modeButtons)button.setAttribute("aria-pressed",String(button.dataset.mode===mode));
 for(const device of ["mouse","touch"])document.querySelector("."+device+"-note").textContent=modeHints[mode][device];
 canvas.setAttribute("aria-label",modeHints[mode].label);
 resize();
 return mode;
}
for(const button of modeButtons)button.addEventListener("click",()=>setMode(button.dataset.mode));

document.querySelectorAll(".material").forEach(button=>button.addEventListener("click",()=>{
 material=button.dataset.material;wakeAudio();
 document.querySelectorAll(".material").forEach(b=>{const active=b===button;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active))});
}));
const countSlider=document.querySelector("#bead-count");
const countReadout=document.querySelector("#bead-count-value");
countSlider.min=String(MIN_BEADS);
countSlider.max=String(MAX_BEADS);
countSlider.value=String(N);
countReadout.value=String(N);
countSlider.addEventListener("input",()=>{
 const count=setBeadCount(countSlider.value);
 countSlider.value=String(count);
 countReadout.value=String(count);
});
document.querySelector("#reset").addEventListener("click",reset);
const soundButton=document.querySelector("#sound");
soundButton.addEventListener("click",()=>{
 soundOn=!soundOn; soundButton.setAttribute("aria-pressed",String(soundOn));soundButton.lastElementChild.textContent=soundOn?"Sound on":"Sound off";if(soundOn)wakeAudio();
});

requestAnimationFrame(loop);
