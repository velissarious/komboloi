"use strict";
// Exercise the real event handler and physics integrator without a browser.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const eventHandlers={};
let testNow=1000;
const played=[];
const gains=[];
const mockGradient={addColorStop(){}};
const mockContext={
 createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},
 putImageData(){},createRadialGradient(){return mockGradient},fillRect(){},setTransform(){}
};
const captured=new Set();
let viewport={width:760,height:610,left:0,top:0};
const cabinetMock={dataset:{mode:"classic"}};
const hintsMock={".mouse-note":{textContent:""},".touch-note":{textContent:""}};
const modeButtonsMock=["classic","simulation"].map((mode,i)=>({
 dataset:{mode},pressed:i===0?"true":"false",
 setAttribute(name,value){if(name==="aria-pressed")this.pressed=value},
 addEventListener(name,fn){eventHandlers[mode+"-"+name]={fn}}
}));
const canvas={
 setPointerCapture(id){captured.add(id)},hasPointerCapture(id){return captured.has(id)},releasePointerCapture(id){captured.delete(id)},
 getContext(){return mockContext},getBoundingClientRect(){return viewport},setAttribute(name,value){this[name]=value},
 addEventListener(name,fn,opts){eventHandlers[name]={fn,opts}}
};
const countSliderMock={value:"19",addEventListener(name,fn){eventHandlers["count-"+name]={fn}}};
const countReadoutMock={value:"19"};
const sandbox={
 document:{querySelector(selector){return selector==="#bead-count"?countSliderMock:selector==="#bead-count-value"?countReadoutMock:selector===".cabinet"?cabinetMock:hintsMock[selector]||canvas},createElement(){return canvas},querySelectorAll(selector){return selector===".mode-button"?modeButtonsMock:[]}},
 window:{devicePixelRatio:1,addEventListener(name,fn){eventHandlers["window-"+name]={fn}}},navigator:{userActivation:{hasBeenActive:false,isActive:false}},
 performance:{now(){return testNow}},ResizeObserver:class {observe(){}},requestAnimationFrame(){}
};
const context=vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname,"../docs/app.js"),"utf8"),context);
const evaluate=expr=>vm.runInContext(expr,context);
const wheel=eventHandlers.wheel;
assert.ok(wheel,"The canvas registers a wheel handler");
assert.equal(wheel.opts.passive,false);
function scroll(deltaY,deltaMode=0,modifiers={}){
 let prevented=false;
 wheel.fn({deltaY,deltaMode,buttons:4,preventDefault(){prevented=true},...modifiers});
 return prevented;
}
function center(){return evaluate("beads.reduce((sum,b)=>sum+b.s,0)/N");}
function advance(){evaluate("for(let i=0;i<24;i++)step(1/120)");}
const baseline=center();
assert.ok(scroll(100),"Page scrolling is prevented over the canvas");
advance();
assert.ok(center()>baseline+15,"Scroll down moves beads along the cord");
evaluate("reset()");
assert.ok(scroll(-100));
advance();
assert.ok(center()<baseline-15,"Scroll up moves beads the other way");
evaluate("reset()");
assert.ok(scroll(3,1),"Line-mode mouse input works");
assert.ok(evaluate("beads[0].v")>100);
evaluate("reset()");
for(let i=0;i<8;i++)scroll(10);
assert.ok(evaluate("beads[0].v")>100,"Small trackpad inputs accumulate");
evaluate("reset()");
assert.equal(scroll(100,0,{ctrlKey:true}),false,"Browser zoom gesture is not intercepted");
assert.equal(evaluate("beads[0].v"),0);
assert.equal(scroll(0),false,"Horizontal-only/zero vertical input is ignored");
evaluate("reset()");
scroll(999999);
assert.ok(evaluate("beads.every(b=>Math.abs(b.v)<=1100)"),"Large inputs are bounded");
console.log("Middle-button wheel bead-sliding checks passed.");

// Unmodified wheel motion rotates the whole object, rather than directly
// imparting bead velocity. The middle button is a momentary modifier.
evaluate("reset()");
assert.ok(scroll(100,0,{buttons:0}));
assert.equal(evaluate("angle"),0,"A wheel detent never jumps the angle");
assert.equal(evaluate("angularV"),0,"A wheel detent ramps velocity rather than setting it instantly");
assert.ok(evaluate("wheelAngularImpulse>0"));
assert.ok(evaluate("beads.every(b=>b.v===0)"),"No direct bead impulse on unmodified wheel");
evaluate("step(1/120)");
const firstWheelAngle=evaluate("angle"),firstWheelSpeed=evaluate("angularV");
assert.ok(firstWheelAngle>0&&firstWheelAngle<.02,"First simulation step advances by a small, smooth amount");
evaluate("step(1/120)");
assert.ok(evaluate("angularV")>firstWheelSpeed,"Wheel torque ramps up smoothly");
advance();
assert.ok(evaluate("angle")>firstWheelAngle,"Wheel rotation retains momentum");
evaluate("for(let i=0;i<55;i++)step(1/120)");
assert.ok(evaluate("angle>.25&&angle<.8"),"Single detent makes a substantial smooth turn before balance settling");
evaluate("reset()");
assert.ok(scroll(-100,0,{buttons:0}));
assert.equal(evaluate("angle"),0);
advance();
assert.ok(evaluate("angle<0&&angularV<0"));
evaluate("reset()");
for(let i=0;i<8;i++)scroll(10,0,{buttons:0});
assert.equal(evaluate("angle"),0);
advance();
assert.ok(evaluate("angle>.1"));
scroll(1e8,0,{buttons:0});
assert.ok(evaluate("Math.abs(angularV+wheelAngularImpulse)<=MAX_FLIP_SPEED"));
evaluate("reset()");
assert.equal(scroll(80,0,{buttons:0,ctrlKey:true}),false);
assert.equal(scroll(80,0,{buttons:0,metaKey:true}),false);
assert.equal(evaluate("angle"),0);
assert.equal(evaluate("wheelAngularImpulse"),0);

evaluate("reset()");
for(let i=0;i<45;i++){
 const before=evaluate("angle");
 scroll(100,0,{buttons:0});
 assert.equal(evaluate("angle"),before,"Repeated detents never introduce angular discontinuities");
 evaluate("for(let j=0;j<12;j++)step(1/120)");
}
assert.ok(evaluate("angle>2*Math.PI"),"Continuous scrolling can complete a full turn");
evaluate("reset()");
scroll(100,0,{buttons:0});
let autoScrollPrevented=false;
evaluate("angularV=2");
eventHandlers.mousedown.fn({button:1,preventDefault(){autoScrollPrevented=true}});
assert.ok(autoScrollPrevented,"Middle-button press prevents browser autoscroll");
assert.equal(evaluate("angularV"),0,"Holding the middle button steadies the loop for sliding");
assert.equal(evaluate("wheelAngularImpulse"),0,"Middle-button press cancels undelivered wheel torque");
assert.ok(scroll(100,0,{buttons:0}),"Middle hold works even if WheelEvent omits button state");
assert.ok(evaluate("beads[0].v>0"));
assert.equal(evaluate("angle"),0,"Middle hold does not rotate the loop directly");
eventHandlers["window-mouseup"].fn({button:1});
assert.ok(scroll(100,0,{buttons:0}));
assert.ok(evaluate("wheelAngularImpulse>0"),"Releasing the middle button immediately restores rotation");
advance();
assert.ok(evaluate("angle>0"));
eventHandlers.mousedown.fn({button:1,preventDefault(){}});
eventHandlers["window-blur"].fn();
assert.equal(evaluate("middleHeld"),false,"Losing window focus clears the modifier");
eventHandlers.mousedown.fn({button:1,preventDefault(){}});
eventHandlers["window-pointercancel"].fn({pointerType:"mouse"});
assert.equal(evaluate("middleHeld"),false,"Cancelled mouse gesture clears the modifier");
let auxPrevented=false;
eventHandlers.auxclick.fn({button:1,preventDefault(){auxPrevented=true}});
assert.ok(auxPrevented,"Middle auxiliary click prevents default browser behavior");
console.log("Smooth unmodified wheel torque, continuous turning, momentum and momentary middle-button modifier passed.");

// A quick release carries the cursor's actual velocity; a pause or cancellation does not.
evaluate("reset();dragging=8;beginDragMotion(beads[dragging].s,100);trackDragMotion(beads[dragging].s+80,130);finishDragMotion(135)");
assert.ok(evaluate("beads[dragging].v")>1100,"A quick flick can exceed the old velocity cap");
assert.ok(evaluate("beads[dragging].v")<=1700,"The new flick speed remains bounded");
evaluate("reset();dragging=8;beginDragMotion(beads[dragging].s,100);trackDragMotion(beads[dragging].s-80,130);finishDragMotion(135)");
assert.ok(evaluate("beads[dragging].v")<-1100,"Flicking works in the reverse direction");
evaluate("reset();dragging=8;beginDragMotion(beads[dragging].s,100);trackDragMotion(beads[dragging].s+80,130);finishDragMotion(500)");
assert.equal(evaluate("beads[dragging].v"),0,"Holding the bead before release does not launch it with stale velocity");
evaluate("reset();dragging=8;beginDragMotion(beads[dragging].s,100);trackDragMotion(beads[dragging].s+80,130);finishDragMotion(135,true)");
assert.equal(evaluate("beads[dragging].v"),0,"Cancelling a drag does not launch the bead");
console.log("Flick momentum checks passed.");

// Test the real collision-sample selection and strength-dependent gain.
// The browser's audio implementation is mocked; this does not evaluate timbre.
context.testingAudio={
 state:"running",destination:{},
 createBufferSource(){return {playbackRate:{value:1},connect(){},start(){played.push(this.buffer)}}},
 createGain(){const gain={value:0};gains.push(gain);return {gain,connect(){}}}
};
evaluate("reset();audioContext=testingAudio;for(const m of Object.keys(sounds))soundBuffers.set(m,m)");
for(const m of ["amber","olive","onyx"]){
 testNow+=100;
 evaluate('material='+JSON.stringify(m)+';click(.3)');
 assert.equal(played.at(-1),m,"The selected material routes its own sample");
}
testNow+=100;evaluate("click(.15)");const quiet=gains.at(-1).value;
testNow+=100;evaluate("click(.9)");assert.ok(gains.at(-1).value>quiet,"Impact strength changes volume");
const count=played.length;testNow+=100;evaluate("soundOn=false;click(1)");assert.equal(played.length,count,"Mute is respected");
testNow+=100;evaluate('soundOn=true;material="olive";soundBuffers.delete("olive");click(1)');assert.equal(played.length,count,"Do not play a mismatched sample if the selected sample is unavailable");
console.log("Material routing and gain checks passed.");

// The actual range input changes bead count, keeps it after reset, and cannot
// pack more beads than fit on the cord.
assert.equal(countSliderMock.min,"7");
assert.equal(countSliderMock.max,"25");
assert.equal(countSliderMock.value,"19");
assert.equal(countReadoutMock.value,"19");
function changeCount(n){
 countSliderMock.value=String(n);
 eventHandlers["count-input"].fn();
}
function assertCount(n){
 assert.equal(evaluate("N"),n);
 assert.equal(evaluate("beads.length"),n);
 assert.equal(countReadoutMock.value,String(n));
 assert.ok(evaluate("beads[0].s>=MIN-1e-6 && beads.at(-1).s<=MAX+1e-6"),"Beads stay on the physical cord");
 assert.ok(evaluate("beads.every((b,i)=>!i||b.s-beads[i-1].s>=DIAM-1e-6)"),"Beads do not overlap after count change");
 assert.equal(evaluate("new Set(beads.map(b=>b.seed)).size"),n,"Each bead uses a distinct texture seed");
}
evaluate("reset();soundOn=false;globalThis.retainedBead=beads[8];beads[8].v=290");
changeCount(20);assertCount(20);
assert.ok(evaluate("beads.includes(retainedBead) && retainedBead.v===290"),"Adding a bead retains existing objects and momentum");
changeCount(25);assertCount(25);
changeCount(7);assertCount(7);
evaluate("reset()");assertCount(7);
changeCount(100);assertCount(25);
changeCount(-100);assertCount(7);
changeCount(16);assertCount(16);
for(const n of [24,8,21,11,25,7,19]){
 scroll(150);advance();
 changeCount(n);assertCount(n);
}
evaluate("reset();for(let i=0;i<240;i++)step(1/120)");
assert.equal(evaluate("beads.every(b=>Number.isFinite(b.s) && Number.isFinite(b.v))"),true);
console.log("Bead-count slider, physical spacing, and reset checks passed.");

// Exercise the actual pointer handlers, including the ±π wrap and pointer capture.
const point=(x,y)=>evaluate('({x:offsetX+scale*('+x+'),y:offsetY+scale*('+y+')})');
function pointer(name,x,y,type="mouse",id=1){
 const p=point(x,y);
 testNow+=16;
 eventHandlers[name].fn({isPrimary:true,button:0,pointerId:id,pointerType:type,clientX:p.x,clientY:p.y,type:name,preventDefault(){}});
}
function rotateGesture(turns,type){
 evaluate("reset();soundOn=false");
 const cx=evaluate("CX"),cy=evaluate("FLIP_Y"),r=cy-evaluate("CY");
 pointer("pointerdown",cx,cy-r,type);
 assert.ok(evaluate("rotating"),"Grabbing the knot starts the flip");
 assert.ok(captured.has(1));
 for(let k=1;k<=64;k++){
  const t=-Math.PI/2+k/64*turns*Math.PI*2;
  pointer("pointermove",cx+r*Math.cos(t),cy+r*Math.sin(t),type);
 }
 assert.ok(Math.abs(evaluate("angle")-turns*2*Math.PI)<1e-6,"Rotation crosses the seam without clamping");
 pointer("pointerup",cx,cy-r,type);
 assert.ok(!captured.has(1));
 assert.equal(evaluate("rotating"),false);
 assert.ok(Math.sign(evaluate("angularV"))===Math.sign(turns),"Quick flip retains momentum in its own direction");
 const before=evaluate("angle");
 advance();
 assert.ok(Math.sign(evaluate("angle")-before)===Math.sign(turns));
}
rotateGesture(2,"mouse");
rotateGesture(-1,"touch");
evaluate("reset();soundOn=false");
pointer("pointerdown",380,93,"touch");
pointer("pointermove",565,278,"touch");
pointer("pointercancel",565,278,"touch");
assert.equal(evaluate("angularV"),0,"Cancelled flip stops without a stale launch");
evaluate("reset();angle=Math.PI;angularV=0");
const flipped=evaluate("({x:CX-(at(beads[9].s).x-CX),y:FLIP_Y-(at(beads[9].s).y-FLIP_Y)})");
pointer("pointerdown",flipped.x,flipped.y,"touch");
assert.equal(evaluate("dragging"),9,"A bead can still be grabbed after a half-turn");
pointer("pointerup",flipped.x,flipped.y,"touch");
console.log("Full rotation, touch gesture, momentum, cancellation and rotated bead hit-testing passed.");

// A half-turn reverses the gravity component along the same part of the cord.
function gravityVelocity(orientation){
 return evaluate('reset();setBeadCount(7);beads.forEach((b,i)=>{b.s=MIN+12+i*(MAX-MIN-24)/6;b.v=0});angle='+orientation+';angularV=0;step(1/120);beads[1].v');
}
const upright=gravityVelocity(0),inverted=gravityVelocity(Math.PI);
assert.ok(Math.abs(upright)>2&&Math.abs(upright+inverted)<.001,
 "Gravity is relative to the actual orientation of the strand");
assert.ok(evaluate("GRAVITY/SLIDE_DAMPING > 2*310/2.8"),"Free sliding is substantially faster than v0.4");
evaluate("reset();angle=7.1;angularV=0;for(let i=0;i<480;i++)step(1/120)");
assert.ok(Number.isFinite(evaluate("angle")),"Free balancing remains stable at unrestricted angles");
assert.ok(evaluate("beads.every(b=>Number.isFinite(b.s) && Number.isFinite(b.v))"));
console.log("Rotation-dependent gravity, faster sliding and free settling passed.");

// The complete strand must fit through every orientation even on narrow screens.
const maxCordRadius=evaluate("Math.max(...path.map(p=>Math.hypot(p.x-CX,p.y-FLIP_Y)))+R*1.29+12");
assert.ok(maxCordRadius<evaluate("FLIP_DIAMETER/2"),"Beads and shadows fit in the rotating envelope");
assert.ok(evaluate("FLIP_Y-(CY-91)+12 < FLIP_DIAMETER/2"),"The tassel fits through a complete turn");
evaluate("reset();setBeadCount(25);soundOn=false;angularV=12");
for(let i=0;i<720;i++){
 evaluate("step(1/120)");
 assert.ok(evaluate("beads.every(b=>Number.isFinite(b.s) && Number.isFinite(b.v))"),"Fast release at maximum bead count remains numerically stable");
}
console.log("Full-rotation frame bounds and maximum-count stress passed.");

// Cord deformation responds to the strand's weight and orientation while
// preserving arc length and the material-coordinate mapping.
evaluate("reset();soundOn=false;angle=Math.PI/2;middleHeld=true");
const referenceTurn=evaluate("at(length/2).x");
evaluate("for(let i=0;i<240;i++)step(1/120)");
assert.ok(Math.abs(evaluate("at(length/2).x")-referenceTurn)>12,"The cord bends visibly when turned sideways");
assert.equal(evaluate("path.at(-1).s"),evaluate("length"));
assert.ok(evaluate("path.every((p,i)=>!i||p.s>path[i-1].s)"),"The cord path remains monotone");
const displacement=evaluate("flex.bend");
evaluate("angle=-Math.PI/2;angularV=0;for(let i=0;i<360;i++)step(1/120)");
assert.ok(displacement*evaluate("flex.bend")<0,"Changing orientation reverses the flexible response");
assert.ok(evaluate("Math.max(...path.map(p=>Math.hypot(p.x-CX,p.y-FLIP_Y)))+R*1.29+12<FLIP_DIAMETER/2"),"The flexible strand does not clip the frame");
evaluate("middleHeld=false;reset()");
assert.ok(evaluate("Math.abs(at(length/2).x-CX)<1e-6&&flex.bend===0&&flex.sag===0&&flex.pinch===0"),"Reset restores reference cord");
console.log("Load-driven flexible cord, fixed length and reset checks passed.");
let maximumEnvelope=0;
for(const bend of [-55,0,55])for(const sag of [-32,0,32])for(const pinch of [-15,0,15]){
 evaluate("flex.bend="+bend+";flex.sag="+sag+";flex.pinch="+pinch+";rebuildCord()");
 maximumEnvelope=Math.max(maximumEnvelope,evaluate("Math.max(...path.map(p=>Math.hypot(p.x-CX,p.y-FLIP_Y)))+R*1.29+12"));
}
assert.ok(maximumEnvelope<evaluate("FLIP_DIAMETER/2"),"Extreme flexible shapes fit; largest radius "+maximumEnvelope);
evaluate("reset()");

// Balance torque depends on load, not a preferred "upright" angle.
evaluate("reset();soundOn=false;setBeadCount(7);beads.forEach((b,i)=>{b.s=MIN+50+i*BEAD_SPACING;b.v=0});angle=0");
const torqueLeft=evaluate("balanceAcceleration()");
evaluate("beads.forEach((b,i)=>{b.s=MAX-50-(N-1-i)*BEAD_SPACING;b.v=0})");
const torqueRight=evaluate("balanceAcceleration()");
assert.ok(torqueLeft<-.1&&torqueRight>.1,"Opposite bead groups produce opposing balance torque");
evaluate("angle=Math.PI");
assert.ok(evaluate("balanceAcceleration()")<-.1,"Turning the same load over reverses its torque");
evaluate("reset();angle=Math.PI/2;angularV=0");
const tilted=evaluate("angle");
evaluate("for(let i=0;i<120;i++)step(1/120)");
assert.ok(Math.abs(evaluate("angle")-tilted)>.02,"An unsupported asymmetric orientation settles under gravity");
evaluate("reset();angle=Math.PI/2;middleHeld=true;angularV=0;for(let i=0;i<120;i++)step(1/120)");
assert.equal(evaluate("angle"),Math.PI/2,"The middle-button grip takes priority over balance torque");
evaluate("middleHeld=false;reset()");
console.log("Load-dependent balance torque, free settling and held grip passed.");

// Classic keeps the v0.6 material-coordinate finger and the original scale.
assert.equal(evaluate("mode"),"classic");
assert.equal(cabinetMock.dataset.mode,"classic");
const classicScale=evaluate("scale");
evaluate("setBeadCount(19);reset();soundOn=false;middleHeld=true");
const classicGrip=evaluate("(beads[8].s+beads[9].s)/2");
const classicPoint=evaluate("at("+classicGrip+")");
const classicPixel=point(classicPoint.x,classicPoint.y);
eventHandlers.pointerdown.fn({isPrimary:true,button:2,pointerType:"mouse",pointerId:6,clientX:classicPixel.x,clientY:classicPixel.y,preventDefault(){}});
assert.equal(evaluate("finger.split"),9,"Classic has the same material-coordinate stop");
assert.equal(evaluate("simRope"),null,"Classic never activates articulated physics");
assert.ok(evaluate("visibleFinger()===finger"),"A desktop mouse grip draws the virtual finger");
assert.equal(evaluate("path.length"),evaluate("referencePath.length"));
for(let i=0;i<60;i++){
 if(i%12===0)scroll(220,0,{buttons:4});
 evaluate("step(1/120)");
 assertFingerBarrier();
}
evaluate("clearFinger();reset();middleHeld=false");
pointer("pointerdown",380,93,"touch",1);
const oldStop=evaluate("at((beads[7].s+beads[8].s)/2)");
const stopPixel=point(oldStop.x,oldStop.y);
eventHandlers.pointerdown.fn({isPrimary:false,button:0,pointerType:"touch",pointerId:2,clientX:stopPixel.x,clientY:stopPixel.y,preventDefault(){}});
assert.ok(captured.has(1)&&captured.has(2)&&evaluate("finger!==null&&simRope===null&&rotating"));
assert.equal(evaluate("visibleFinger()"),null,"Real touch never draws a fake finger");
const beforeStop=evaluate("finger.s");
const newStop=evaluate("at(finger.s+14)");
pointer("pointermove",newStop.x,newStop.y,"touch",2);
assert.ok(evaluate("finger.s")>beforeStop+5,"Classic's second finger still moves the stop along the cord");
assertFingerBarrier();
eventHandlers.pointerup.fn({pointerId:2,type:"pointerup"});
assert.ok(captured.has(1)&&!captured.has(2)&&evaluate("finger===null&&rotating"),"Releasing the Classic stop leaves the first touch active");
pointer("pointerup",380,93,"touch",1);
// A second touch within 24 screen pixels of the strand still creates a
// stop. If the original manipulator lifts, a new non-primary touch works.
viewport={width:312,height:462,left:0,top:0};evaluate("resize();reset()");
pointer("pointerdown",380,93,"touch",1);
const nearStop=evaluate("at((beads[7].s+beads[8].s)/2)");
const nearPixel=point(nearStop.x,nearStop.y);
eventHandlers.pointerdown.fn({isPrimary:false,button:0,pointerType:"touch",pointerId:2,clientX:nearPixel.x-24,clientY:nearPixel.y,preventDefault(){}});
assert.ok(evaluate("finger?.pointerId===2&&visibleFinger()===null"),"Classic allows an imprecise second touch without a rendered finger");
eventHandlers.pointerup.fn({pointerId:1,type:"pointerup"});
assert.ok(captured.has(2)&&!captured.has(1));
const knotPixel=point(380,93);
eventHandlers.pointerdown.fn({isPrimary:false,button:0,pointerType:"touch",pointerId:3,clientX:knotPixel.x,clientY:knotPixel.y,preventDefault(){}});
assert.ok(captured.has(3)&&evaluate("activePointer===3&&rotating"),"A fresh finger can replace the first touch while the stop stays held");
eventHandlers.pointerup.fn({pointerId:3,type:"pointerup"});
eventHandlers.pointerup.fn({pointerId:2,type:"pointerup"});
viewport={width:760,height:610,left:0,top:0};evaluate("resize();reset()");

evaluate("reset();material='onyx';soundOn=false;globalThis.modeBead=beads[5];beads[5].v=123");
const beforeSwitch=evaluate("beads.map(b=>b.s)");
const cordLength=evaluate("length");
eventHandlers["simulation-click"].fn();
assert.equal(evaluate("mode"),"simulation");
assert.equal(cabinetMock.dataset.mode,"simulation");
assert.deepEqual(modeButtonsMock.map(b=>b.pressed),["false","true"]);
assert.match(hintsMock[".mouse-note"].textContent,/pick up/);
assert.match(canvas["aria-label"],/Simulation mode/);
assert.ok(evaluate("scale")<classicScale);
assert.equal(evaluate("length"),cordLength);
assert.deepEqual(evaluate("beads.map(b=>b.s)"),beforeSwitch);
assert.ok(evaluate("beads[5]===modeBead&&beads[5].v===123&&N===19&&material==='onyx'&&!soundOn"));
assert.equal(evaluate("setMode('invalid')"),"simulation");
evaluate("reset()");
assert.equal(evaluate("mode"),"simulation","Reset stays in the chosen mode");
console.log("Mode selector, Classic stop and two-touch handling, preserved bead state and mode-specific scale passed.");

// The full closed-loop reach plus tassel fits around a central grip,
// even when the real viewport is narrow. Test actual desk coordinates.
for(const [width,height] of [[1200,780],[760,610],[312,462],[680,320]]){
 viewport={width,height,left:0,top:0};
 evaluate("resize()");
 assert.ok(evaluate("Math.min(CX-deskBounds(86).minX,deskBounds(86).maxX-CX,FLIP_Y-deskBounds(86).minY,deskBounds(86).maxY-FLIP_Y)>length/2"),"A centred grip has full reach and tassel clearance in "+width+"x"+height);
 assert.equal(evaluate("length"),cordLength);
}
viewport={width:760,height:610,left:0,top:0};
evaluate("resize();reset()");
console.log("Full swing envelope fits desktop, phone portrait and phone landscape without shortening the cord.");


function assertFingerBarrier(){
 assert.ok(evaluate("!finger||beads.every((b,i)=>i<finger.split?b.s<=finger.s-FINGER_CLEARANCE+1e-6:b.s>=finger.s+FINGER_CLEARANCE-1e-6)"));
 assert.ok(evaluate("!finger||beads.every((b,i)=>!i||b.s-beads[i-1].s>=DIAM-1e-6)"));
 assert.ok(evaluate("beads.every(b=>b.s>=MIN-1e-6&&b.s<=MAX+1e-6)"));
}
function assertSim(){
 assert.ok(evaluate("simRope.nodes.every(n=>[n.x,n.y,n.px,n.py].every(Number.isFinite))"));
 assert.ok(evaluate("beads.every((b,i)=>Number.isFinite(b.s)&&Number.isFinite(b.v)&&b.s>=MIN-1e-5&&b.s<=MAX+1e-5&&(!i||b.s-beads[i-1].s>=DIAM-1e-5))"),"Beads stay on the cord without material-coordinate overlap");
 assert.ok(evaluate("simStops().every(g=>beads.every((b,i)=>i<g.split?b.s<=g.s-FINGER_CLEARANCE+1e-5:b.s>=g.s+FINGER_CLEARANCE-1e-5))"),"Feasible grips prevent beads crossing");
 assert.ok(evaluate("[...simRope.grips.values()].every(g=>Math.hypot(simRope.nodes[g.idx].x-g.x,simRope.nodes[g.idx].y-g.y)<1e-5)"),"Every grip is independently pinned");
}
function frames(n){evaluate("for(let i=0;i<"+n+";i++)step(1/120)");assertSim();}
function averageY(){return evaluate("simRope.nodes.reduce((sum,n)=>sum+n.y,0)/ROPE_SEGMENTS");}
function perimeter(){return evaluate("simRope.nodes.reduce((sum,n,i)=>{const q=simRope.nodes[(i+1)%ROPE_SEGMENTS];return sum+Math.hypot(n.x-q.x,n.y-q.y)},0)");}
function touch(name,id,x,y,primary=false){
 const p=point(x,y);testNow+=16;
 eventHandlers[name].fn({isPrimary:primary,button:0,pointerId:id,pointerType:"touch",clientX:p.x,clientY:p.y,type:name,preventDefault(){}});
}
function touchAt(name,id,s,primary=false){
 const q=evaluate("at("+s+")");touch(name,id,q.x,q.y,primary);
}
// A released object starts falling without requiring a first interaction.
evaluate("reset();soundOn=false;setBeadCount(19)");
const beforeFall=averageY();
frames(120);assert.ok(averageY()>beforeFall+120,"Unheld cord falls under gravity");
frames(480);
const floorGap=evaluate("deskBounds(28).maxY-Math.max(...simRope.nodes.slice(1).map(n=>n.y))");
assert.ok(floorGap<5,"A falling rope reaches the floor: "+floorGap);
assert.equal(evaluate("simRope.grips.size"),0);
assert.ok(Math.abs(perimeter()/cordLength-1)<.06,"Cord length on the floor stays approximately constant: "+perimeter()/cordLength);
const settled=averageY();frames(240);
assert.ok(Math.abs(averageY()-settled)<100,"The rope remains near the floor");
function minSpatialGap(){
 return evaluate("(()=>{let d=Infinity;for(let i=0;i<N;i++)for(let j=i+1;j<N;j++){const a=at(beads[i].s),b=at(beads[j].s);d=Math.min(d,Math.hypot(a.x-b.x,a.y-b.y))}return d})()");
}
assert.ok(minSpatialGap()>evaluate("DIAM")*.78,"The resting pile must not contain deeply overlapping beads");
console.log("Free fall, floor contact, settling, spatial separation and retained physical cord length passed.");

// A first touch near the rope on a small phone can pick it up. It need
// not land on the rendered cord or be the primary pointer.
viewport={width:312,height:462,left:0,top:0};
evaluate("resize();reset()");
frames(600);
const freeKnot=evaluate("at(0)");
const reach=evaluate("20/scale");
touch("pointerdown",1,freeKnot.x+reach,freeKnot.y,true);
assert.equal(evaluate("simRope.grips.size"),1,"20 CSS px near the cord is sufficient on a small phone");
assert.ok(captured.has(1));
assert.equal(evaluate("visibleFinger()"),null);
touch("pointermove",1,380,278,true);
frames(180);
const firstGrip=evaluate("({...simRope.grips.get(1)})");
assert.ok(Math.abs(firstGrip.y-278)<140,"First touch lifts from the floor into the working area");
const suspended=averageY();
// Choose an exposed material coordinate away from the first grip.
function freeCordPoint(exclude=[]){
 const all=evaluate("simRope.nodes.map(n=>({s:n.s,x:n.x,y:n.y,nearest:Math.min(...beads.map(b=>Math.hypot(at(b.s).x-n.x,at(b.s).y-n.y)))}))");
 const candidates=all.filter(n=>exclude.every(g=>Math.min(Math.abs(n.s-g.s),cordLength-Math.abs(n.s-g.s))>90));
 return candidates.sort((a,b)=>b.nearest-a.nearest)[0];
}
const second=freeCordPoint([firstGrip]);
touch("pointerdown",2,second.x,second.y);
assert.ok(evaluate("simRope.grips.has(2)"),"Second touch on exposed cord becomes an independent grip");
assert.ok(captured.has(1)&&captured.has(2));
const g2=evaluate("({...simRope.grips.get(2)})");
const third=freeCordPoint([firstGrip,g2]);
touch("pointerdown",3,third.x,third.y);
assert.ok(evaluate("simRope.grips.has(3)"),"Third touch on exposed cord is also supported");
assert.equal(evaluate("simRope.grips.size"),3);
assert.equal(evaluate("visibleFinger()"),null);
touch("pointermove",2,700,140);
frames(120);
assert.ok(evaluate("simRope.grips.get(2).x!=="+g2.x+"||simRope.grips.get(2).y!=="+g2.y));
assert.equal(evaluate("simRope.grips.get(1).x"),firstGrip.x,"Moving one grip does not move another");
assert.equal(evaluate("simRope.grips.get(1).y"),firstGrip.y);
assert.ok(evaluate("[...simRope.grips.values()].every(a=>[...simRope.grips.values()].every(b=>Math.hypot(a.x-b.x,a.y-b.y)<=Math.min(Math.abs(a.s-b.s),length-Math.abs(a.s-b.s))+2))"),"Grips cannot stretch the physical cord beyond its material reach");
assert.ok(Math.abs(perimeter()/cordLength-1)<.08,"Length remains stable under multiple grips: "+perimeter()/cordLength);
touch("pointerup",2,700,140);
assert.equal(evaluate("simRope.grips.size"),2);
assert.ok(captured.has(1)&&captured.has(3)&&!captured.has(2));
touch("pointercancel",3,third.x,third.y);
assert.equal(evaluate("simRope.grips.size"),1);
assert.ok(captured.has(1)&&!captured.has(3));
// A further touch directly on a bead slides that bead, without releasing
// the suspending grip.
let b=evaluate("at(beads[7].s)");
touch("pointerdown",4,b.x,b.y);
assert.equal(evaluate("simRope.actions.get(4).kind"),"bead");
const heldS=evaluate("beads[7].s");
b=evaluate("at(beads[7].s+55)");
touch("pointermove",4,b.x,b.y);frames(24);
assert.ok(evaluate("simRope.actions.get(4).target!=="+heldS),"Second finger can slide a bead");
touch("pointerup",4,b.x,b.y);
assert.ok(evaluate("simRope.grips.has(1)"));
const releasedY=averageY();
touch("pointerup",1,380,278,true);assert.equal(evaluate("simRope.grips.size"),0);
assert.equal(captured.size,0);
frames(600);
assert.ok(averageY()>releasedY+40,"All fingers released: loop falls again rather than reverting to Classic");
assert.equal(evaluate("mode"),"simulation");
assert.ok(evaluate("simRope!==null"));
console.log("Phone hit tolerance, three independent touch grips, length limits, separate release, bead sliding and gravity after release passed.");

// Mouse right-click still provides a persistent visible grip, movable by
// dragging its graphic; the cursor itself can temporarily pick up cord.
viewport={width:760,height:610,left:0,top:0};
evaluate("resize();reset();setBeadCount(25)");
let p=evaluate("at(0)"),px=point(p.x,p.y);
function right(){eventHandlers.pointerdown.fn({isPrimary:true,button:2,pointerType:"mouse",pointerId:6,clientX:px.x,clientY:px.y,preventDefault(){}});}
right();assert.ok(evaluate("simRope.grips.has(VIRTUAL_GRIP)&&visibleFinger()!==null"));
const virtual=evaluate("({...visibleFinger()})");
pointer("pointerdown",virtual.x,virtual.y,"mouse",1);
assert.equal(evaluate("simRope.actions.get(1).kind"),"virtual");
pointer("pointermove",380,278,"mouse",1);pointer("pointerup",380,278,"mouse",1);
frames(180);
assert.ok(evaluate("simRope.grips.has(VIRTUAL_GRIP)"));
const pivot=evaluate("({...visibleFinger()})");
const beforeKick=evaluate("simRope.nodes.map(n=>({x:n.x,y:n.y}))");
scroll(140,0,{buttons:0});frames(120);
assert.equal(evaluate("visibleFinger().x"),pivot.x);
assert.ok(evaluate("simRope.pending")<10);
assert.ok(evaluate("simRope.nodes.map(n=>({x:n.x,y:n.y}))").some((n,i)=>Math.hypot(n.x-beforeKick[i].x,n.y-beforeKick[i].y)>15));
right();assert.equal(evaluate("visibleFinger()"),null);
assert.equal(evaluate("simRope.grips.size"),0);
assert.ok(evaluate("simRope!==null"));
frames(720);
assert.ok(minSpatialGap()>evaluate("DIAM")*.78,"The maximum-count floor pile remains spatially separated");
// With a centrally suspended loop, two independent grips can guide a
// free branch through a full revolution inside the enlarged workspace.
evaluate("reset();setBeadCount(19);globalThis.centreGrip=addSimGrip('centre',length/2,at(length/2));centreGrip.ox=centreGrip.oy=0;moveSimGrip('centre',{x:CX,y:FLIP_Y},performance.now())");
frames(180);
evaluate("globalThis.swingGrip=addSimGrip('swing',0,at(0));swingGrip.ox=swingGrip.oy=0");
for(let i=0;i<=120;i++){
 const a=i/120*2*Math.PI;
 evaluate("moveSimGrip('swing',{x:CX+Math.sin("+a+")*length*.42,y:FLIP_Y+Math.cos("+a+")*length*.42},performance.now())");
 frames(4);
 assert.equal(evaluate("simRope.walls.size"),0,"A guided swing about the centre should not contact the walls");
}
assert.ok(Math.abs(perimeter()/cordLength-1)<.08);
evaluate("removeSimGrip('swing',true);removeSimGrip('centre',true)");
assert.equal(evaluate("simRope.grips.size"),0);
console.log("Full guided two-grip 360-degree swing completed without wall contacts.");
console.log("Desktop virtual grip, mouse wheel swing, release to floor and maximum count passed.");

// A spatial collision between distant material coordinates responds even
// if there are no grips. Isolate two beads and force an approaching contact.
evaluate("reset();setBeadCount(7);const ia=ropeNodeAt(beads[0].s),ib=ropeNodeAt(beads[6].s);beads[0].s=simRope.nodes[ia].s;beads[6].s=simRope.nodes[ib].s;simRope.nodes[ia].x=CX-10;simRope.nodes[ia].y=FLIP_Y;simRope.nodes[ia].px=CX-15;simRope.nodes[ib].x=CX+10;simRope.nodes[ib].y=FLIP_Y;simRope.nodes[ib].px=CX+15;simRope.contacts.clear();");
const contact=evaluate("globalThis.impactContacts=new Set();projectBeadContacts(new Map(),1/120,impactContacts)");
assert.ok(contact>80,"Spatial contacts work even without a grip");
assert.ok(evaluate("impactContacts.has('0:6')"));
assert.ok(evaluate("Math.hypot(simSample(beads[0].s).x-simSample(beads[6].s).x,simSample(beads[0].s).y-simSample(beads[6].s).y)>20"),"Collision separates distant bead groups");
console.log("Ungripped nonadjacent bead spatial collision passed.");

// Switching modes or changing count releases pointer capture, without
// losing settings or leaving the rope solver active in Classic.
evaluate("reset();setBeadCount(21);soundOn=false;material='onyx'");
touchAt("pointerdown",1,0,true);
assert.ok(captured.has(1));
const beforeReturn=evaluate("beads.map(b=>b.s)");
eventHandlers["classic-click"].fn();
assert.equal(evaluate("mode"),"classic");
assert.equal(cabinetMock.dataset.mode,"classic");
assert.deepEqual(modeButtonsMock.map(b=>b.pressed),["true","false"]);
assert.match(hintsMock[".touch-note"].textContent,/holds beads/);
assert.ok(!captured.has(1)&&evaluate("simRope===null&&finger===null&&activePointer===null"));
assert.equal(evaluate("path.length"),evaluate("referencePath.length"));
assert.deepEqual(evaluate("beads.map(b=>b.s)"),beforeReturn);
assert.equal(evaluate("scale"),classicScale);
assert.ok(evaluate("N===21&&material==='onyx'&&!soundOn"));
console.log("Returning to Classic releases captures and restores original scale and physics without resetting preferences.");
