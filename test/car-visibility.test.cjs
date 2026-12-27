const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const helpers=html.slice(html.indexOf('function ensureCarsVisible(){'),html.indexOf('function setCarName('));
const replace=html.slice(html.indexOf('function replaceLaneModel('),html.indexOf('// Load independently;'));
function sceneFixture(){
 const scene={add(car){car.parent=this;},remove(car){car.parent=null;}};
 const roadster={parent:scene,visible:true},sports={parent:null,visible:false};
 const sandbox={scene,roadster,sports,player:roadster,opponent:sports,localLane:0,playerName:'KEN',opponentName:'RIVAL',
  setPlayerName(){},setOpponentName(){},console:{error(){}},
  parseEmbeddedCar:async encoded=>{if(encoded==='bad')throw Error('load failed');return {encoded}},
  buildEmbeddedCar(gltf,old){const car={parent:scene,visible:true,gltf};scene.remove(old);return car;}
 };
 vm.createContext(sandbox);vm.runInContext(helpers+'\n'+replace,sandbox);
 return sandbox;
}
test('both cars are restored and remain visible when lanes are swapped',()=>{
 const c=sceneFixture();c.ensureCarsVisible();
 assert.equal(c.sports.visible,true);assert.equal(c.sports.parent,c.scene);
 c.roadster.visible=false;c.selectLane(1);
 assert.equal(c.player,c.sports);assert.equal(c.opponent,c.roadster);
 assert.equal(c.roadster.visible,true);assert.equal(c.sports.visible,true);
});
test('one failed GLB load keeps its fallback visible and does not strand the other car',async()=>{
 const c=sceneFixture();const fallback=c.sports;
 await c.replaceLaneModel('good',0);
 await c.replaceLaneModel('bad',1);
 assert.equal(c.player,c.roadster);assert.equal(c.opponent,fallback);
 assert.equal(c.roadster.parent,c.scene);assert.equal(fallback.parent,c.scene);
 assert.equal(c.roadster.visible,true);assert.equal(fallback.visible,true);
});
