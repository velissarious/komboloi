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
let finger=null,heldRope=null;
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
 endHeldRope();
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
 if(mode==="simulation")startHeldRope();
}
function moveFinger(s){
 if(!finger)return;
 finger.s=clampFingerS(s,finger.split);
 fitFingerGroups();
}
// Experimental trick physics: a closed ring of Verlet particles with
// fixed material-length constraints, pinned at the virtual finger. The
// two paths from finger to knot can hang and swing independently.
const ROPE_SEGMENTS=48, ROPE_ITERATIONS=12, ROPE_NODE_SPEED=1800;
function deskPoint(e){
 const p=screenPoint(e);return {x:CX+p.x,y:FLIP_Y+p.y};
}
function rotateToDesk(p,a){
 const x=p.x-CX,y=p.y-FLIP_Y,c=Math.cos(a),s=Math.sin(a);
 return {x:CX+x*c-y*s,y:FLIP_Y+x*s+y*c};
}
function ropeNodeAt(s){
 const ns=heldRope.nodes;let best=0,dist=Infinity;
 for(let i=0;i<ns.length;i++){
  const d0=Math.abs(ns[i].s-s),d=Math.min(d0,length-d0);
  if(d<dist){dist=d;best=i;}
 }
 return best;
}
function syncHeldPath(){
 const ns=heldRope.nodes;
 path.length=ns.length+1;
 for(let i=0;i<ns.length;i++){
  const n=ns[i],p=path[i]||(path[i]={});p.x=n.x;p.y=n.y;p.s=n.s;
 }
 const p=path[ns.length]||(path[ns.length]={});p.x=ns[0].x;p.y=ns[0].y;p.s=length;
}
function startHeldRope(){
 if(!finger)return;
 const oldAngle=angle;
 const primaryS=activePointer===null?null:rotating?0:dragging>=0?beads[dragging].s:null;
 const coords=[0,finger.s];
 for(let i=1;i<ROPE_SEGMENTS;i++){
  const s=i*length/ROPE_SEGMENTS;
  if(Math.abs(s-finger.s)>7)coords.push(s);
 }
 coords.sort((a,b)=>a-b);
 const nodes=coords.map(s=>{
  const q=rotateToDesk(at(s),oldAngle);
  return {s,x:q.x,y:q.y,px:q.x,py:q.y,mass:.35};
 });
 const pin=coords.indexOf(finger.s),n=nodes[pin];
 heldRope={nodes,pin,anchor:{x:n.x,y:n.y},grab:null,pending:0,contacts:new Set()};
 // All held coordinates are now in the desk frame. The finger stays put
 // while the remaining cord hangs and reacts to its own weight.
 angle=0;angularV=0;wheelAngularImpulse=0;
 rotating=false;dragging=-1;dragMotion=null;flipMotion=null;
 syncHeldPath();
 if(primaryS!==null){
  const idx=ropeNodeAt(primaryS),p=nodes[idx];
  if(idx!==pin)heldRope.grab={kind:"node",idx,x:p.x,y:p.y,previousX:p.x,previousY:p.y,time:performance.now(),vx:0,vy:0};
 }
}
function endHeldRope(){
 if(!heldRope)return;
 const ns=heldRope.nodes,k=ns[0];
 let x=0,y=0;
 for(const n of ns){x+=n.x-k.x;y+=n.y-k.y;}
 // Match the old loop approximately to the direction of the released cord.
 const a=Math.hypot(x,y)>1?Math.atan2(y,x)-Math.PI/2:0;
 heldRope=null;
 cancelGesture();angle=a;angularV=0;wheelAngularImpulse=0;resetFlex();
}
function deskBounds(inset){
 return {minX:-offsetX/scale+inset,maxX:(logicalWidth-offsetX)/scale-inset,
   minY:-offsetY/scale+inset,maxY:(logicalHeight-offsetY)/scale-inset};
}
function boundPoint(p,inset){
 const b=deskBounds(inset);
 return {x:Math.max(b.minX,Math.min(b.maxX,p.x)),y:Math.max(b.minY,Math.min(b.maxY,p.y))};
}
function moveHeldAnchor(p){
 if(heldRope)heldRope.anchor=boundPoint(p,32);
}
function heldNodeTarget(grab){
 const h=heldRope,n=h.nodes[grab.idx],a=h.anchor;
 const reach0=Math.abs(n.s-finger.s),reach=Math.min(reach0,length-reach0)*.985;
 let p=boundPoint(grab,grab.idx===0?86:31);
 const dx=p.x-a.x,dy=p.y-a.y,d=Math.hypot(dx,dy);
 if(d>reach&&d>0)p={x:a.x+dx/d*reach,y:a.y+dy/d*reach};
 return p;
}
function setHeldGrab(kind,idx,p){
 heldRope.grab={kind,idx,x:p.x,y:p.y,previousX:p.x,previousY:p.y,time:performance.now(),vx:0,vy:0};
}
function moveHeldGrab(p,now){
 const g=heldRope?.grab;if(!g)return;
 if(g.kind==="anchor"){moveHeldAnchor(p);return;}
 const elapsed=Math.max(4,now-g.time);
 g.vx=g.vx*.25+clamp((p.x-g.previousX)*1000/elapsed,ROPE_NODE_SPEED)*.75;
 g.vy=g.vy*.25+clamp((p.y-g.previousY)*1000/elapsed,ROPE_NODE_SPEED)*.75;
 g.x=p.x;g.y=p.y;g.previousX=p.x;g.previousY=p.y;g.time=now;
}
function finishHeldGrab(cancelled=false){
 const h=heldRope,g=h?.grab;if(!g)return;
 if(g.kind==="node"){
  const n=h.nodes[g.idx],age=performance.now()-g.time;
  const freshness=cancelled||age>120?0:Math.max(0,1-age/140);
  n.px=n.x-g.vx*freshness/120;n.py=n.y-g.vy*freshness/120;
 }
 h.grab=null;
}
function kickHeldArm(delta){
 heldRope.pending=clamp(heldRope.pending+delta*2.7,ROPE_NODE_SPEED);
}
function stepHeldRope(dt){
 const h=heldRope,ns=h.nodes,pin=h.pin,grab=h.grab?.kind==="node"?h.grab:null;
 for(const n of ns)n.mass=.35;
 ns[0].mass+=1.7;
 for(const b of beads)ns[ropeNodeAt(b.s)].mass+=1;
 // Blend mouse-wheel impulses into a lateral kick around the finger. The
 // selected bead determines which of the two branches receives the swing.
 const kick=h.pending*(-Math.expm1(-18*dt));h.pending-=kick;
 const left=selected<finger.split;
 for(let i=0;i<ns.length;i++){
  const n=ns[i];
  if(i===pin||i===grab?.idx)continue;
  const dx=n.x-h.anchor.x,dy=n.y-h.anchor.y,d=Math.hypot(dx,dy);
  if(kick&&d>4&&i!==0&&((n.s<finger.s)===left)){
   const leverage=Math.min(1,d/130);
   n.px+=dy/d*kick*dt*leverage;n.py-=dx/d*kick*dt*leverage;
  }
  let vx=(n.x-n.px)*.992,vy=(n.y-n.py)*.992;
  const speed=Math.hypot(vx,vy),max=ROPE_NODE_SPEED*dt;
  if(speed>max){vx*=max/speed;vy*=max/speed;}
  n.px=n.x;n.py=n.y;n.x+=vx;n.y+=vy+GRAVITY*1.2*dt*dt;
 }
 const pinned=(i)=>i===pin||i===grab?.idx;
 const target=grab?heldNodeTarget(grab):null;
 if(grab){const n=ns[grab.idx];n.px=n.x;n.py=n.y;}
 for(let pass=0;pass<ROPE_ITERATIONS;pass++){
  ns[pin].x=h.anchor.x;ns[pin].y=h.anchor.y;
  if(grab){ns[grab.idx].x=target.x;ns[grab.idx].y=target.y;}
  // Alternate traversal so corrections do not favor either branch.
  for(let k=0;k<ns.length;k++){
   const i=pass%2?k:ns.length-1-k,j=(i+1)%ns.length,a=ns[i],b=ns[j];
   const rest=j===0?length-a.s:b.s-a.s;
   const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.0001;
   const wa=pinned(i)?0:1/a.mass,wb=pinned(j)?0:1/b.mass,sum=wa+wb;
   if(!sum)continue;
   const correction=(d-rest)/d;
   a.x+=dx*correction*wa/sum;a.y+=dy*correction*wa/sum;
   b.x-=dx*correction*wb/sum;b.y-=dy*correction*wb/sum;
  }
  for(let i=0;i<ns.length;i++){
   if(pinned(i))continue;
   const n=ns[i],p=boundPoint(n,i===0?86:32);
   if(p.x!==n.x){n.x=p.x;n.px=n.x;}
   if(p.y!==n.y){n.y=p.y;n.py=n.y;}
  }
 }
 ns[pin].x=ns[pin].px=h.anchor.x;ns[pin].y=ns[pin].py=h.anchor.y;
 if(grab){ns[grab.idx].x=target.x;ns[grab.idx].y=target.y;}
 syncHeldPath();
}
// Cross-branch collisions are spatial, unlike the usual adjacent-bead
// contacts along the cord. They give a clack when one group strikes the
// other and gently push their free rope particles away from each other.
function heldArmContacts(dt){
 const h=heldRope,contacts=new Set(),pushes=new Map();let hit=0,moved=false;
 function addPush(idx,dx,dy){
  if(idx===h.pin||idx===h.grab?.idx)return;
  const v=pushes.get(idx)||{x:0,y:0};v.x+=dx;v.y+=dy;pushes.set(idx,v);
 }
 for(let i=0;i<finger.split;i++)for(let j=finger.split;j<N;j++){
  const a=beads[i],b=beads[j],p=at(a.s),q=at(b.s),dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);
  if(d>=DIAM*.90)continue;
  const key=i+":"+j;contacts.add(key);
  const aIdx=ropeNodeAt(a.s),bIdx=ropeNodeAt(b.s),na=h.nodes[aIdx],nb=h.nodes[bIdx];
  const nx=d>.001?dx/d:Math.cos(p.t+Math.PI/2),ny=d>.001?dy/d:Math.sin(p.t+Math.PI/2);
  const vaX=(na.x-na.px)/dt+a.v*Math.cos(p.t),vaY=(na.y-na.py)/dt+a.v*Math.sin(p.t);
  const vbX=(nb.x-nb.px)/dt+b.v*Math.cos(q.t),vbY=(nb.y-nb.py)/dt+b.v*Math.sin(q.t);
  const approach=(vaX-vbX)*nx+(vaY-vbY)*ny;
  if(!h.contacts.has(key)&&approach>80)hit=Math.max(hit,approach);
  if(aIdx===bIdx)continue;
  const push=Math.min(5,Math.max(0,DIAM*.90-d)*.18);
  addPush(aIdx,-nx*push,-ny*push);addPush(bIdx,nx*push,ny*push);
 }
 for(const [idx,v] of pushes){
  const n=h.nodes[idx],m=Math.hypot(v.x,v.y),limit=m>8?8/m:1;
  const p=boundPoint({x:n.x+v.x*limit,y:n.y+v.y*limit},idx===0?86:32);
  n.x=p.x;n.y=p.y;moved=true;
 }
 h.contacts=contacts;if(moved)syncHeldPath();return hit;
}
function reset(){
 clearFinger();resetFlex();beads.length=0; const center=length/2;
 for(let i=0;i<N;i++)beads.push({s:center+(i-(N-1)/2)*BEAD_SPACING,v:0,seed:i*517+11});
 cancelGesture();angularV=0;wheelAngularImpulse=0;angle=0;selected=Math.floor(N/2);wheelRemainder=0;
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
 clearFinger();cancelGesture();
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

function nearest(p){
 let best=0,dist=Infinity;
 for(let i=0;i<path.length-1;i++){const a=path[i],b=path[i+1],dx=b.x-a.x,dy=b.y-a.y;
 const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
 const d=(a.x+t*dx-p.x)**2+(a.y+t*dy-p.y)**2;
 if(d<dist){dist=d;best=a.s+t*(b.s-a.s)}}
 return {s:best,dist:Math.sqrt(dist)};
}
function resize(){
 const box=canvas.getBoundingClientRect(), dpr=Math.min(window.devicePixelRatio||1,2.5);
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
 // A second touch pinches the cord: a sliding stop in Classic, a stationary grip in Simulation.
 if(!heldRope&&e.pointerType==="touch"&&!e.isPrimary){
  if(activePointer!==null&&finger===null){
   const cord=nearest(worldPoint(e));
   if(cord.dist<50){placeFinger(cord.s,e.pointerId);canvas.setPointerCapture(e.pointerId);e.preventDefault();}
  }
  return;
 }
 // Right-click toggles the grip without tying up the left button.
 if(e.button===2&&e.pointerType!=="touch"){
  e.preventDefault();
  if(finger)clearFinger();
  else{
   const cord=nearest(worldPoint(e));
   if(cord.dist<50){wakeAudio();placeFinger(cord.s);}
  }
  return;
 }
 if(heldRope){
  if(e.button>0||activePointer!==null||e.pointerId===finger.pointerId)return;
  const p=deskPoint(e),cord=nearest(p),h=heldRope;
  if(finger.pointerId===null&&Math.hypot(p.x-h.anchor.x,p.y-h.anchor.y)<35){
   setHeldGrab("anchor",h.pin,p);
  }else if(cord.dist<55||Math.hypot(p.x-path[0].x,p.y-path[0].y)<65){
   let best=0,distance=Infinity;
   for(let i=0;i<N;i++){const q=at(beads[i].s),d=Math.hypot(p.x-q.x,p.y-q.y);if(d<distance){distance=d;best=i;}}
   selected=best;
   const idx=ropeNodeAt(cord.s);
   if(idx===h.pin)return;
   setHeldGrab("node",idx,p);
  }else return;
  wakeAudio();activePointer=e.pointerId;canvas.setPointerCapture(e.pointerId);e.preventDefault();return;
 }
 if(!e.isPrimary||e.button>0||activePointer!==null)return;
 wakeAudio();
 const p=worldPoint(e);let distance=Infinity,idx=-1;
 for(let i=0;i<N;i++){const q=at(beads[i].s),d=Math.hypot(p.x-q.x,p.y-q.y);if(d<distance){distance=d;idx=i}}
 const cord=nearest(p);
 const knot=Math.hypot(p.x-CX,p.y-CY)<55||(Math.abs(p.x-CX)<30&&p.y>=CY-95&&p.y<CY);
 // The shield/tassel and exposed cord rotate the whole strand; beads still slide.
 if(knot||(distance>=56&&cord.dist<24)){
   rotating=true;beginFlipMotion(screenPoint(e),performance.now());
 }else if(distance<56){
   angularV=0;wheelAngularImpulse=0;dragging=idx;selected=idx;grabOffset=beads[idx].s-cord.s;target=beads[idx].s;beginDragMotion(target,performance.now());
 }else return;
 activePointer=e.pointerId;
 canvas.setPointerCapture(e.pointerId);e.preventDefault();
}
function pointerMove(e){
 if(finger&&e.pointerId===finger.pointerId){
  if(heldRope)moveHeldAnchor(deskPoint(e));
  else{
   const cord=nearest(worldPoint(e));
   if(cord.dist<75)moveFinger(cord.s);
  }
  return;
 }
 if(e.pointerId!==activePointer)return;
 if(heldRope){moveHeldGrab(deskPoint(e),performance.now());return;}
 if(rotating){trackFlipMotion(screenPoint(e),performance.now());return;}
 if(dragging<0)return;
 const p=worldPoint(e);
 target=Math.max(MIN,Math.min(MAX,nearest(p).s+grabOffset));
 trackDragMotion(target,performance.now());
}
function release(e){
 if(finger&&e.pointerId===finger.pointerId){clearFinger();return;}
 if(e.pointerId!==activePointer)return;
 const cancelled=e.type==="pointercancel";
 if(heldRope)finishHeldGrab(cancelled);
 else if(rotating)finishFlipMotion(performance.now(),cancelled);
 else finishDragMotion(performance.now(),cancelled);
 cancelGesture();
}
canvas.addEventListener("pointerdown",pointerDown);canvas.addEventListener("pointermove",pointerMove);
canvas.addEventListener("pointerup",release);canvas.addEventListener("pointercancel",release);
canvas.addEventListener("lostpointercapture",e=>{
 if(finger&&e.pointerId===finger.pointerId){clearFinger();return;}
 if(e.pointerId===activePointer){finishHeldGrab(true);angularV=0;cancelGesture();}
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
window.addEventListener("blur",()=>{middleHeld=false;});
window.addEventListener("pointercancel",e=>{if(e.pointerType==="mouse")middleHeld=false;});

// Normalize discrete mouse wheels (pixels/lines/pages) and smooth trackpads.
// Impulses are bounded; gravity and bead collisions still govern the movement.
function spinWheel(e){
 if(e.ctrlKey||e.metaKey||!e.deltaY||!Number.isFinite(e.deltaY))return;
 e.preventDefault();
 if(dragging!==-1||rotating||heldRope?.grab)return;
 const pixels=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?100:1);
 const delta=Math.max(-260,Math.min(260,pixels));
 wakeAudio();
 // Some browsers omit pressed-button state on WheelEvent; remember the
 // middle button from mousedown until mouseup anywhere in the window.
 if(!middleHeld&&!(e.buttons&4)){
  if(heldRope){kickHeldArm(delta);wheelRemainder=0;return;}
  // A notched mouse supplies discrete events, but the loop must not jump.
  // Queue a bounded angular impulse and feed it into the fixed-step simulation.
  wheelAngularImpulse=clamp(angularV+wheelAngularImpulse+delta*SCROLL_TORQUE_GAIN,MAX_FLIP_SPEED)-angularV;
  wheelRemainder=0;
  return;
 }
 angularV=0;wheelAngularImpulse=0;if(heldRope)heldRope.pending=0; // Slide beads, rather than kicking the held arm.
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
  e.preventDefault();if(activePointer===null){const dir=e.key.toLowerCase()==="q"?-1:1;if(heldRope)kickHeldArm(dir*100);else{angle+=dir*Math.PI/12;angularV=0;wheelAngularImpulse=0;}}
 }else if(e.key.toLowerCase()==="f"){
  e.preventDefault();if(finger)clearFinger();else placeFinger(beads[selected].s+DIAM/2);
 }else if(e.key==="Escape"){clearFinger();e.preventDefault();}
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
 if(!heldRope&&!rotating&&dragging<0&&!middleHeld){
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
 if(heldRope)stepHeldRope(dt);else updateFlex(dt);
 for(let i=0;i<N;i++){
  const b=beads[i],q=at(b.s);
  if(i===dragging){
    const force=(target-b.s)*170; b.v+=(force-b.v*17)*dt;
  }else{
    b.v+=(Math.sin(q.t+angle)*GRAVITY-b.v*SLIDE_DAMPING)*dt;
  }
  b.v=Math.max(-MAX_BEAD_SPEED,Math.min(MAX_BEAD_SPEED,b.v));b.s+=b.v*dt;
 }
 let hit=0;
 for(let pass=0;pass<6;pass++){
  if(beads[0].s<MIN){hit=Math.max(hit,Math.abs(beads[0].v));beads[0].s=MIN;beads[0].v=Math.abs(beads[0].v)*.1;}
  if(beads[N-1].s>MAX){hit=Math.max(hit,Math.abs(beads[N-1].v));beads[N-1].s=MAX;beads[N-1].v=-Math.abs(beads[N-1].v)*.1;}
  if(finger){
   const left=beads[finger.split-1],right=beads[finger.split];
   if(left&&left.s>finger.s-FINGER_CLEARANCE){
    if(left.v>0){hit=Math.max(hit,left.v);left.v=-left.v*.1;}
    left.s=finger.s-FINGER_CLEARANCE;
   }
   if(right&&right.s<finger.s+FINGER_CLEARANCE){
    if(right.v<0){hit=Math.max(hit,-right.v);right.v=-right.v*.1;}
    right.s=finger.s+FINGER_CLEARANCE;
   }
  }
  for(let i=0;i<N-1;i++){
   if(finger&&i===finger.split-1)continue;
   let a=beads[i],b=beads[i+1],gap=b.s-a.s;
   if(gap<DIAM){
    const overlap=DIAM-gap;
    const aw=i===dragging?.18:(i+1===dragging?.82:.5);
    a.s-=overlap*aw;b.s+=overlap*(1-aw);
    const approach=a.v-b.v;
    if(approach>0){if(pass===0)hit=Math.max(hit,approach);a.v-=approach*.55;b.v+=approach*.55;}
   }
  }
 }
 if(finger)fitFingerGroups();
 if(heldRope)hit=Math.max(hit,heldArmContacts(dt));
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
function drawFinger(){
 if(!finger)return;
 const p=at(finger.s);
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
 if(heldRope){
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
  mouse:"Right-click to grip · Drag grip to centre · Flick free cord · Scroll to swing · Middle + scroll: slide",
  touch:"Second touch grips · Move grip to centre · Flick free cord",
  label:"Komboloi, Simulation mode. Right-click or F to grip. Drag the virtual finger toward the centre for full swings. Flick a free branch or scroll to swing; middle button plus scroll slides beads. On touch, a second finger anchors the grip. Escape releases the grip; Home resets."
 }
};
function setMode(next){
 if(!Object.hasOwn(modeHints,next)||next===mode)return mode;
 // A mode change changes the viewport and possibly the coordinate frame.
 // End any active gestures, not the current bead positions or settings.
 clearFinger();cancelGesture();middleHeld=false;
 angularV=0;wheelAngularImpulse=0;wheelRemainder=0;
 mode=next;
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
