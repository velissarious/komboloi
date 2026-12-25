"use strict";
const canvas = document.querySelector("#beads");
const ctx = canvas.getContext("2d", {alpha:false});
const W=760,H=610, CX=380,CY=93,R=22, DIAM=43;
const MIN_BEADS=7, DEFAULT_BEADS=19, MAX_BEADS=25, BEAD_SPACING=DIAM+.3;
let N=DEFAULT_BEADS;
const beads=[];
const path=[];
const palette={
 amber:{stops:["#fff0b1","#f5b04d","#c46b1c","#83310c","#4f1b08"],dark:"#7f390b",light:"#fff0b6"},
 olive:{stops:["#fff0c4","#d7ac70","#ad783f","#76502e","#4f311d"],dark:"#593719",light:"#f7e3bb"},
 onyx:{stops:["#b5b4b8","#6b696d","#363339","#201f24","#111015"],dark:"#15141a",light:"#e4e6ed"}
};
let material="amber", soundOn=true, scale=1, offsetX=0, offsetY=0, angle=0, angularV=0, dragging=-1, grabOffset=0, target=0, lastSound=0, draggingHead=false, selected=Math.floor(N/2);
let lastFrame=performance.now(), physicsRemainder=0, logicalWidth=W,logicalHeight=H;
const sounds={amber:"click.wav",olive:"click-olive.wav",onyx:"click-onyx.wav"};
const soundBuffers=new Map(), soundLoading=new Set();
let audioContext=null;
const MAX_BEAD_SPEED=1700, MAX_FLICK_SPEED=1700;
let dragMotion=null;
let wheelRemainder=0;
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
function at(s){
 s=Math.max(0,Math.min(length,s));let lo=0,hi=path.length-1;
 while(hi-lo>1){let m=(lo+hi)>>1;if(path[m].s<s)lo=m;else hi=m}
 const a=path[lo],b=path[hi],t=(s-a.s)/(b.s-a.s||1);
 return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,t:Math.atan2(b.y-a.y,b.x-a.x)};
}
function reset(){
 beads.length=0; const center=length/2;
 for(let i=0;i<N;i++)beads.push({s:center+(i-(N-1)/2)*BEAD_SPACING,v:0,seed:i*517+11});
 dragging=-1;draggingHead=false;angularV=0;angle=0;selected=Math.floor(N/2);wheelRemainder=0;dragMotion=null;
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
 dragging=-1;draggingHead=false;dragMotion=null;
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
 const effectiveWidth=box.width<560?610:W; scale=Math.min(box.width/effectiveWidth,box.height/(H+28));offsetX=(box.width-W*scale)/2;offsetY=(box.height-H*scale)/2;
 ctx.setTransform(dpr,0,0,dpr,0,0);
}
new ResizeObserver(resize).observe(canvas);resize();
function worldPoint(e){
 const b=canvas.getBoundingClientRect(),x=(e.clientX-b.left-offsetX)/scale-CX,y=(e.clientY-b.top-offsetY)/scale-CY,c=Math.cos(angle),s=Math.sin(angle);
 return {x:CX+x*c+y*s,y:CY-x*s+y*c};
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
 if(!e.isPrimary||e.button>0)return;
 wakeAudio();
 const p=worldPoint(e);let distance=Infinity,idx=-1;
 for(let i=0;i<N;i++){const q=at(beads[i].s),d=Math.hypot(p.x-q.x,p.y-q.y);if(d<distance){distance=d;idx=i}}
 if(Math.hypot(p.x-CX,p.y-CY)<55){draggingHead=true;}
 else if(distance<56){dragging=idx;selected=idx;grabOffset=beads[idx].s-nearest(p).s;target=beads[idx].s;beginDragMotion(target,performance.now());}
 else return;
 canvas.setPointerCapture(e.pointerId);e.preventDefault();
}
function pointerMove(e){
 if(dragging<0&&!draggingHead)return;
 const p=worldPoint(e);
 if(draggingHead){const b=canvas.getBoundingClientRect();const dx=(e.clientX-b.left-offsetX)/scale-CX;angularV+=Math.max(-2,Math.min(2,dx*.015-angle*2));return;}
 target=Math.max(MIN,Math.min(MAX,nearest(p).s+grabOffset));
 trackDragMotion(target,performance.now());
 const q=at(beads[dragging].s);
 angularV+=Math.max(-.07,Math.min(.07,(p.x-q.x)*.002));
}
function release(e){if(dragging!==-1||draggingHead){finishDragMotion(performance.now(),e.type==="pointercancel");dragging=-1;draggingHead=false;angularV*=1.1}if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);}
canvas.addEventListener("pointerdown",pointerDown);canvas.addEventListener("pointermove",pointerMove);
canvas.addEventListener("pointerup",release);canvas.addEventListener("pointercancel",release);
canvas.addEventListener("lostpointercapture",()=>{dragging=-1;draggingHead=false;dragMotion=null;});

// The wheel drives the strand in either direction, without page scrolling.
// Normalize discrete mouse wheels (pixels/lines/pages) and smooth trackpads.
// Impulses are bounded; gravity and bead collisions still govern the movement.
function spinWheel(e){
 if(e.ctrlKey||e.metaKey||!e.deltaY||!Number.isFinite(e.deltaY))return;
 e.preventDefault();
 if(dragging!==-1||draggingHead)return;
 const pixels=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?100:1);
 const delta=Math.max(-260,Math.min(260,pixels));
 const impulse=delta*3.1;
 for(const bead of beads)bead.v=Math.max(-1100,Math.min(1100,bead.v+impulse));
 angularV=Math.max(-1.5,Math.min(1.5,angularV-delta*.0025));
 wakeAudio();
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
  beads[selected].v+=direction*400; angularV+=direction*.15;
  if(e.key===" ") selected=(selected+1)%N;
 }else if(e.key==="Home"){reset();e.preventDefault();}
});
function step(dt){
 angularV+=(-angle*13-angularV*4)*dt;angle+=angularV*dt;angle=Math.max(-.45,Math.min(.45,angle));
 for(let i=0;i<N;i++){
  const b=beads[i],q=at(b.s);
  if(i===dragging){
    const force=(target-b.s)*170; b.v+=(force-b.v*17)*dt;
  }else{
    b.v+=(Math.sin(q.t+angle)*310-b.v*2.8)*dt;
  }
  b.v=Math.max(-MAX_BEAD_SPEED,Math.min(MAX_BEAD_SPEED,b.v));b.s+=b.v*dt;
 }
 let hit=0;
 for(let pass=0;pass<6;pass++){
  if(beads[0].s<MIN){hit=Math.max(hit,Math.abs(beads[0].v));beads[0].s=MIN;beads[0].v=Math.abs(beads[0].v)*.1;}
  if(beads[N-1].s>MAX){hit=Math.max(hit,Math.abs(beads[N-1].v));beads[N-1].s=MAX;beads[N-1].v=-Math.abs(beads[N-1].v)*.1;}
  for(let i=0;i<N-1;i++){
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
function draw(){
 ctx.setTransform(canvas.width/logicalWidth,0,0,canvas.height/logicalHeight,0,0);
 ctx.drawImage(canvasTexture,0,0,logicalWidth,logicalHeight);
 ctx.save();ctx.translate(offsetX,offsetY);ctx.scale(scale,scale);
 ctx.translate(CX,CY);ctx.rotate(angle);ctx.translate(-CX,-CY);
 drawCord();beads.forEach(drawBead);drawHead();ctx.restore();
}
function loop(now){
 physicsRemainder+=Math.min(.04,(now-lastFrame)/1000);lastFrame=now;
 while(physicsRemainder>=1/120){step(1/120);physicsRemainder-=1/120}
 draw();requestAnimationFrame(loop);
}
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
