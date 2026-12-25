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
assert.equal(evaluate("heldRope"),null,"Classic never activates articulated physics");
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
assert.ok(captured.has(1)&&captured.has(2)&&evaluate("finger!==null&&heldRope===null&&rotating"));
const beforeStop=evaluate("finger.s");
const newStop=evaluate("at(finger.s+14)");
pointer("pointermove",newStop.x,newStop.y,"touch",2);
assert.ok(evaluate("finger.s")>beforeStop+5,"Classic's second finger still moves the stop along the cord");
assertFingerBarrier();
eventHandlers.pointerup.fn({pointerId:2,type:"pointerup"});
assert.ok(captured.has(1)&&!captured.has(2)&&evaluate("finger===null&&rotating"),"Releasing the Classic stop leaves the first touch active");
pointer("pointerup",380,93,"touch",1);

evaluate("reset();material='onyx';soundOn=false;globalThis.modeBead=beads[5];beads[5].v=123");
const beforeSwitch=evaluate("beads.map(b=>b.s)");
const cordLength=evaluate("length");
eventHandlers["simulation-click"].fn();
assert.equal(evaluate("mode"),"simulation");
assert.equal(cabinetMock.dataset.mode,"simulation");
assert.deepEqual(modeButtonsMock.map(b=>b.pressed),["false","true"]);
assert.match(hintsMock[".mouse-note"].textContent,/centre/);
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

// The finger creates a material-coordinate barrier and a real fixed pin.
evaluate("setBeadCount(19);reset();soundOn=false;middleHeld=true");
const sGrip=evaluate("(beads[8].s+beads[9].s)/2");
const gripPos=evaluate("at("+sGrip+")");
const gripPixel=point(gripPos.x,gripPos.y);
let rightPrevented=false;
eventHandlers.pointerdown.fn({isPrimary:true,button:2,pointerType:"mouse",pointerId:6,clientX:gripPixel.x,clientY:gripPixel.y,preventDefault(){rightPrevented=true}});
assert.ok(rightPrevented);
assert.equal(evaluate("finger.split"),9,"A right click separates the two intended groups");
assert.ok(evaluate("heldRope&&heldRope.nodes.length>35"),"The grip switches to an articulated rope");
function assertFingerBarrier(){
 assert.ok(evaluate("!finger||beads.every((b,i)=>i<finger.split?b.s<=finger.s-FINGER_CLEARANCE+1e-6:b.s>=finger.s+FINGER_CLEARANCE-1e-6)"),"No bead crosses the held finger");
 assert.ok(evaluate("!finger||beads.every((b,i)=>!i||b.s-beads[i-1].s>=DIAM-1e-6)"),"The held bead groups do not overlap in material coordinates");
 assert.ok(evaluate("beads.every(b=>b.s>=MIN-1e-6&&b.s<=MAX+1e-6)"));
}
function assertPin(){
 assert.ok(evaluate("heldRope.nodes[heldRope.pin].x===heldRope.anchor.x&&heldRope.nodes[heldRope.pin].y===heldRope.anchor.y"),"The fulcrum remains fixed");
 assert.ok(evaluate("heldRope.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)&&Number.isFinite(n.px)&&Number.isFinite(n.py))"),"All rope particles remain finite");
}
assertFingerBarrier();
const anchorPos=evaluate("({...heldRope.anchor})");
pointer("pointerdown",anchorPos.x,anchorPos.y,"mouse",1);
assert.equal(evaluate("heldRope.grab.kind"),"anchor");
pointer("pointermove",380,155,"mouse",1);
pointer("pointerup",380,155,"mouse",1);
assert.ok(Math.abs(evaluate("heldRope.anchor.y")-155)<1,"The visible fingertip can be dragged upward to suspend the loop");
for(let i=0;i<240;i++){
 if(i%12===0)scroll(220,0,{buttons:4});
 evaluate("step(1/120)");
 assertFingerBarrier();
 assertPin();
}
evaluate("middleHeld=false;selected=3");
const pinBefore=evaluate("({...heldRope.anchor})"),ropeBefore=evaluate("heldRope.nodes.map(n=>({x:n.x,y:n.y}))");
for(let i=0;i<240;i++){
 if(i%20===0)scroll(200,0,{buttons:0});
 evaluate("step(1/120)");
 assertFingerBarrier();
 assertPin();
}
assert.deepEqual(evaluate("({...heldRope.anchor})"),pinBefore,"Ordinary wheel swings the free arm rather than the grip");
const measuredRopeLength=evaluate("heldRope.nodes.reduce((sum,n,i)=>{const q=heldRope.nodes[(i+1)%heldRope.nodes.length];return sum+Math.hypot(n.x-q.x,n.y-q.y)},0)");
// Check the actual geometric perimeter, not only material coordinates.
assert.ok(Math.abs(measuredRopeLength/evaluate("length")-1)<.03,"The closed cord remains approximately length-preserving under wheel input");
const ropeAfter=evaluate("heldRope.nodes.map(n=>({x:n.x,y:n.y}))");
assert.ok(ropeAfter.some((n,i)=>Math.hypot(n.x-ropeBefore[i].x,n.y-ropeBefore[i].y)>15),"Wheel input makes the rope move");
assert.equal(evaluate("finger.split"),9,"Swinging cannot move beads between the held groups");
// Pull a free portion above the virtual finger. The second branch can
// remain hanging while the selected section moves independently.
evaluate("moveHeldAnchor({x:CX,y:235});for(let i=0;i<180;i++)step(1/120)");
const swingIdx=evaluate("ropeNodeAt(finger.s/2)");
evaluate("setHeldGrab('node',"+swingIdx+",{x:CX+95,y:110});for(let i=0;i<120;i++)step(1/120)");
assert.ok(evaluate("heldRope.nodes["+swingIdx+"].y<heldRope.anchor.y-60"),"A free branch can be lifted over the finger");
assert.ok(evaluate("heldRope.nodes.some(n=>n.s>finger.s&&n.y>heldRope.anchor.y+40)"),"The other branch can remain hanging below the grip");
assertPin();assertFingerBarrier();
evaluate("finishHeldGrab(false)");
// A cross-branch collision has its own sound/impact event.
evaluate("heldRope.contacts.clear();const ia=ropeNodeAt(beads[3].s),ib=ropeNodeAt(beads[12].s);heldRope.nodes[ia].x=CX-10;heldRope.nodes[ia].y=FLIP_Y;heldRope.nodes[ia].px=CX-15;heldRope.nodes[ia].py=FLIP_Y;heldRope.nodes[ib].x=CX+10;heldRope.nodes[ib].y=FLIP_Y;heldRope.nodes[ib].px=CX+15;heldRope.nodes[ib].py=FLIP_Y;beads[3].s=heldRope.nodes[ia].s;beads[12].s=heldRope.nodes[ib].s;syncHeldPath()");
assert.ok(evaluate("heldArmContacts(1/120)")>80,"Opposing moving groups generate a spatial impact");
eventHandlers.pointerdown.fn({isPrimary:true,button:2,pointerType:"mouse",pointerId:6,clientX:gripPixel.x,clientY:gripPixel.y,preventDefault(){}});
assert.equal(evaluate("finger"),null,"The next right click releases the finger");
assert.equal(evaluate("heldRope"),null,"Releasing the grip restores the ordinary loop");
assert.equal(evaluate("path.length"),evaluate("referencePath.length"));
let menuPrevented=false;
eventHandlers.contextmenu.fn({preventDefault(){menuPrevented=true}});
assert.ok(menuPrevented,"The context menu does not interrupt the grip");

// The second touch pins the cord; the first becomes the free-arm drag.
evaluate("reset();soundOn=false;middleHeld=false");
pointer("pointerdown",380,93,"touch",1);
assert.ok(evaluate("rotating"));
const touchGrip=evaluate("at((beads[7].s+beads[8].s)/2)");
const touchPixel=point(touchGrip.x,touchGrip.y);
eventHandlers.pointerdown.fn({isPrimary:false,button:0,pointerType:"touch",pointerId:2,clientX:touchPixel.x,clientY:touchPixel.y,preventDefault(){}});
assert.equal(evaluate("finger.pointerId"),2);
assert.ok(captured.has(1)&&captured.has(2)&&evaluate("heldRope.grab!==null"));
const touchSplit=evaluate("finger.split");
pointer("pointermove",565,278,"touch",1);
evaluate("for(let i=0;i<30;i++)step(1/120)");
assert.equal(evaluate("finger.split"),touchSplit);
assertFingerBarrier();assertPin();
pointer("pointerup",565,278,"touch",1);
assert.ok(!captured.has(1)&&captured.has(2)&&evaluate("heldRope!==null"),"Releasing the swinging finger leaves the grip held");
eventHandlers.pointerup.fn({pointerId:2,type:"pointerup"});
assert.equal(evaluate("finger"),null);
assert.ok(!captured.has(2)&&evaluate("heldRope===null"));
// Pull the node opposite the grip around an entire circle. Its target
// must be reachable at each angle, without any wall clamp, and the
// constraint solver must leave the entire rope within the padded tray.
evaluate("reset();placeFinger(length/2);moveHeldAnchor({x:CX,y:FLIP_Y});for(let i=0;i<180;i++)step(1/120);globalThis.wallTouches=0;globalThis.originalBoundPoint=boundPoint;boundPoint=(p,inset)=>{const q=originalBoundPoint(p,inset);if(q.x!==p.x||q.y!==p.y)wallTouches++;return q};setHeldGrab('node',0,{x:CX,y:FLIP_Y+length*.44})");
for(let i=0;i<=120;i++){
 const a=i/120*2*Math.PI;
 evaluate("moveHeldGrab({x:CX+Math.sin("+a+")*length*.44,y:FLIP_Y+Math.cos("+a+")*length*.44},performance.now());for(let j=0;j<4;j++)step(1/120)");
 assertPin();assertFingerBarrier();
}
assert.equal(evaluate("wallTouches"),0,"A full guided revolution around a central grip does not hit the simulation walls");
evaluate("boundPoint=originalBoundPoint;finishHeldGrab(true);reset()");
console.log("Full 360-degree guided swing around a centred grip passed without wall contacts.");

evaluate("reset();setBeadCount(25);placeFinger((beads[11].s+beads[12].s)/2);");
for(let i=0;i<15;i++){
 evaluate("moveHeldAnchor({x:CX+"+(i%2===0?-130:130)+",y:FLIP_Y});for(let j=0;j<20;j++)step(1/120)");
 assertFingerBarrier();assertPin();
}
evaluate("setBeadCount(19)");
assert.equal(evaluate("finger"),null,"Changing count releases the virtual grip");
evaluate("placeFinger(length/2);reset()");
assert.equal(evaluate("finger"),null,"Reset releases the virtual grip");
console.log("Articulated trick mode: fixed pin, independently raised branch, cross-branch clack, two-touch hold, maximum count and reset passed.");

// Switching away from a held simulation cancels captures and restores the
// Classic interaction model without losing count or preferences.
evaluate("reset();setBeadCount(21);placeFinger(length/2,2)");
captured.add(2);
evaluate("activePointer=1");captured.add(1);
const beforeReturn=evaluate("beads.map(b=>b.s)");
eventHandlers["classic-click"].fn();
assert.equal(evaluate("mode"),"classic");
assert.equal(cabinetMock.dataset.mode,"classic");
assert.deepEqual(modeButtonsMock.map(b=>b.pressed),["true","false"]);
assert.match(hintsMock[".touch-note"].textContent,/holds beads/);
assert.ok(!captured.has(1)&&!captured.has(2)&&evaluate("heldRope===null&&finger===null&&activePointer===null"));
assert.equal(evaluate("path.length"),evaluate("referencePath.length"));
assert.deepEqual(evaluate("beads.map(b=>b.s)"),beforeReturn);
assert.equal(evaluate("scale"),classicScale);
assert.ok(evaluate("N===21&&material==='onyx'&&!soundOn"));
console.log("Returning to Classic releases captures and restores its scale and physics without resetting preferences.");
