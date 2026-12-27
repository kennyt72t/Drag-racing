const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {WebSocket}=require('ws');
const {resolveCollision,damageStage}=require('../damage-physics.js');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function vehicle(x,overrides={}){return {x,z:0,speed:0,lateral:0,damage:0,destroyed:false,...overrides};}
test('collision damage builds, respects all stage boundaries, and does not damage separated cars',()=>{
 const a=vehicle(-3.1),b=vehicle(3.1);
 assert.equal(resolveCollision(a,b,1/60),false);assert.equal(a.damage,0);assert.equal(b.damage,0);
 assert.deepEqual([0,49.99,50,94.99,95,99.99,100].map(damageStage),['normal','normal','smoke','smoke','fire','fire','exploded']);
 let contact=false,smoke=false,fire=false;
 a.lateral=4;b.lateral=-4;
 for(let i=0;i<1800&&!a.destroyed;i++){
  a.x=-.9;b.x=.9;
  const prev=a.damage;contact=resolveCollision(a,b,1/60,contact);
  assert.ok(a.damage>=prev);
  if(damageStage(a.damage)==='smoke')smoke=true;
  if(damageStage(a.damage)==='fire')fire=true;
 }
 assert.ok(smoke&&fire,'Both visual stages must be reachable before explosion');
 assert.equal(a.damage,100);assert.equal(b.damage,100);assert.equal(a.destroyed,true);assert.equal(a.speed,0);
});
const port=18938;
async function open(){
 const ws=new WebSocket('ws://127.0.0.1:'+port+'/race'),messages=[];
 ws.on('message',data=>messages.push(JSON.parse(data)));
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)});
 return {ws,messages,send:(type,fields={})=>ws.send(JSON.stringify({type,...fields}))};
}
async function until(c,predicate,timeout=4000){
 const start=Date.now();while(Date.now()-start<timeout){const found=c.messages.findLast(predicate);if(found)return found;await wait(25)}
 throw Error('Timed out: '+JSON.stringify(c.messages.at(-1)));
}
test('online clients share damage, destroyed cars end the race, rematches reset both cars',{timeout:25000},async()=>{
 const server=spawn(process.execPath,['server.cjs'],{env:{...process.env,PORT:String(port)},stdio:'pipe'});
 let a,b,timer;
 try{
  for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:'+port+'/health')).ok)break;}catch{}await wait(50)}
  a=await open();a.send('create',{name:'KEN'});
  const created=await until(a,m=>m.type==='state'&&m.players.length===1);
  b=await open();b.send('join',{name:'FRIEND',code:created.code});
  await until(a,m=>m.type==='state'&&m.players.length===2);
  a.send('ready',{ready:true});b.send('ready',{ready:true});
  await until(a,m=>m.type==='state'&&m.phase==='countdown');
  timer=setInterval(()=>{a.send('input',{steer:1,gas:false,nitro:false});b.send('input',{steer:-1,gas:false,nitro:false});},50);
  const smoke=await until(a,m=>m.type==='state'&&m.players.some(p=>p.damage>=50&&p.damage<95),11000);
  assert.ok(smoke.players[0].damage>0);
  const fire=await until(a,m=>m.type==='state'&&m.players.some(p=>p.damage>=95&&p.damage<100),10000);
  assert.ok(fire.players.some(p=>p.damage>=95));
  const blast=await until(a,m=>m.type==='state'&&m.reason==='crash'&&m.players.some(p=>p.destroyed),3500);
  const otherBlast=await until(b,m=>m.type==='state'&&m.reason==='crash'&&m.players.some(p=>p.destroyed));
  assert.equal(blast.players.find(p=>p.destroyed).damage,100);
  assert.equal(otherBlast.players.find(p=>p.destroyed).damage,100);
  const finished=await until(a,m=>m.type==='state'&&m.phase==='finished'&&m.reason==='crash',4000);
  assert.ok(finished.players.some(p=>p.destroyed));
  console.log('Damage stages: smoke -> fire -> explosion; final damage:',finished.players.map(p=>p.damage));
  clearInterval(timer);timer=null;a.messages.length=0;b.messages.length=0;
  a.send('ready',{ready:true});b.send('ready',{ready:true});
  const rematch=await until(a,m=>m.type==='state'&&m.phase==='countdown');
  assert.ok(rematch.players.every(p=>p.damage===0&&!p.destroyed));
 }finally{clearInterval(timer);a?.ws.close();b?.ws.close();server.kill()}
});
