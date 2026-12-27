const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const steps=html.slice(html.indexOf('function stepSoloRace('),html.indexOf('// Keep the other lane'));
const cameraCode=html.slice(html.indexOf('function updateRaceCamera('),html.indexOf('const rivalCamera='));
const viewCode=html.slice(html.indexOf('function renderRace('),html.indexOf('function update(dt,now,physicsDt=dt)'));
function setup(){
 const hud=new Map();
 const c={elapsed:0,dist:0,rivalDist:0,speed:0,nitro:100,steer:0,lateralSpeed:0,rivalFinish:17,phase:'race',
 player:{position:{x:-3.1,z:0},rotation:{y:0}},opponent:{position:{x:3.1,z:0},rotation:{y:0}},
 THREE:{MathUtils:{clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),lerp:(a,b,t)=>a+(b-a)*t}},
 singleDamageStep(){},finish(){c.phase='finished'},$(id){if(!hud.has(id))hud.set(id,{});return hud.get(id)}};
 vm.createContext(c);vm.runInContext(steps,c);return c;
}
test('holding R2 gives both cars the same simulated race time at 60 and 8 frames per second',()=>{
 const a=setup(),b=setup();
 for(let i=0;i<360;i++)a.advanceSoloRace(1/60,true,false,0,0);
 for(let i=0;i<48;i++)b.advanceSoloRace(1/8,true,false,0,0);
 assert.ok(Math.abs(a.elapsed-b.elapsed)<1e-8);
 assert.ok(Math.abs(a.rivalDist-b.rivalDist)<1e-8);
 assert.ok(Math.abs(a.dist-b.dist)<.25);
 assert.ok(a.opponent.position.z<0&&b.opponent.position.z<0);
 assert.ok(Number.isFinite(b.opponent.position.z));
});
test('a long dropped frame cannot make solo rival time jump ahead of the player physics',()=>{
 const c=setup();c.advanceSoloRace(.8,true,false,0,0);
 assert.ok(Math.abs(c.elapsed-.25)<1e-8);
 assert.equal(c.rivalDist,402*Math.pow(c.elapsed/c.rivalFinish,1.25));
 assert.equal(c.opponent.position.z,-c.rivalDist);
});
test('chase camera pulls behind the rival and shows its lane when the player advances',()=>{
 const c=setup();
 c.frontOrbitCamera=false;c.raceMode='single';c.phase='race';
 c.player.position.z=-60;c.opponent.position.z=-30;
 c.THREE.Vector3=class{constructor(x,y,z){this.x=x;this.y=y;this.z=z}};
 c.camera={position:{lerp(v){c.desired=v}},lookAt(x,y,z){c.look={x,y,z}}};
 vm.runInContext(cameraCode,c);c.updateRaceCamera(.25,1000);
 assert.ok(c.desired.z>c.opponent.position.z,'camera should remain behind the trailing rival');
 assert.ok(c.look.x>c.player.position.x&&c.look.x<c.opponent.position.x);
});
test('a distant rival is rendered in its own live camera without dropping the primary view',()=>{
 const c=setup(),calls=[],frame={style:{},getBoundingClientRect(){return {left:100,bottom:600,width:200,height:120}}};
 c.raceMode='single';c.player.position.z=-120;c.opponent.position.z=-50;c.opponent.position.y=.2;
 c.scene={};c.camera={};c.rivalCamera={position:{set(){}},lookAt(){},updateProjectionMatrix(){}};
 c.rivalProbe={x:0,y:0,z:0,copy(){return this},project(){}};
 c.renderer={shadowMap:{autoUpdate:true},setScissorTest(){},setViewport(){},setScissor(){},render(scene,camera){calls.push(camera)}};
 c.ensureCarsVisible=()=>{};c.$=()=>frame;c.innerWidth=1280;c.innerHeight=720;
 vm.runInContext(viewCode,c);c.renderRace();
 assert.equal(frame.style.display,'block');assert.deepEqual(calls,[c.camera,c.rivalCamera]);assert.equal(c.renderer.shadowMap.autoUpdate,true);
});
