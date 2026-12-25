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
const canvas={
 getContext(){return mockContext},getBoundingClientRect(){return {width:760,height:610,left:0,top:0}},
 addEventListener(name,fn,opts){eventHandlers[name]={fn,opts}}
};
const countSliderMock={value:"19",addEventListener(name,fn){eventHandlers["count-"+name]={fn}}};
const countReadoutMock={value:"19"};
const sandbox={
 document:{querySelector(selector){return selector==="#bead-count"?countSliderMock:selector==="#bead-count-value"?countReadoutMock:canvas},createElement(){return canvas},querySelectorAll(){return []}},
 window:{devicePixelRatio:1},navigator:{userActivation:{hasBeenActive:false,isActive:false}},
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
 wheel.fn({deltaY,deltaMode,preventDefault(){prevented=true},...modifiers});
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
console.log("Wheel interaction checks passed.");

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
