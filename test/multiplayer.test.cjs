const test = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {WebSocket}=require('ws');
const port=18937;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function open(){
 const ws=new WebSocket('ws://127.0.0.1:'+port+'/race');
 const messages=[];ws.on('message',data=>messages.push(JSON.parse(data)));
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)});
 return {ws,messages,send:(type,fields={})=>ws.send(JSON.stringify({type,...fields}))};
}
async function until(client,predicate,timeout=2000){
 const start=Date.now();
 while(Date.now()-start<timeout){const found=client.messages.findLast(predicate);if(found)return found;await wait(25);}
 throw Error('Timed out; last message: '+JSON.stringify(client.messages.at(-1)));
}
test('two real WebSocket clients can join, race, finish, rematch, and leave', {timeout:35000},async()=>{
 const server=spawn(process.execPath,['server.cjs'],{env:{...process.env,PORT:String(port)},stdio:'pipe'});
 const clients=[];let timer;
 try{
  for(let i=0;i<100;i++){try{const res=await fetch('http://127.0.0.1:'+port+'/health');if(res.ok)break;}catch{}await wait(50);}
  const a=await open();clients.push(a);a.send('create',{name:'Ken'});
  const created=await until(a,m=>m.type==='state'&&m.players.length===1);
  assert.match(created.code,/^[A-Z2-9]{6}$/);
  const b=await open();clients.push(b);b.send('join',{name:'Friend',code:created.code});
  const joined=await until(a,m=>m.type==='state'&&m.players.length===2);
  assert.equal(joined.players[0].name,'KEN');assert.equal(joined.players[1].name,'FRIEND');
  const c=await open();clients.push(c);c.send('join',{name:'Third',code:created.code});
  assert.match((await until(c,m=>m.type==='error')).message,/full/i);
  a.send('ready',{ready:true});b.send('ready',{ready:true});
  const countdown=await until(a,m=>m.type==='state'&&m.phase==='countdown');
  const otherCountdown=await until(b,m=>m.type==='state'&&m.phase==='countdown');
  assert.equal(countdown.startAt,otherCountdown.startAt);
  timer=setInterval(()=>{a.send('input',{gas:true,nitro:true,brake:0,steer:0});b.send('input',{gas:true,nitro:false,brake:0,steer:0});},50);
  const underway=await until(a,m=>m.type==='state'&&m.phase==='race'&&m.players.some(p=>p.distance>1),8000);
  assert.ok(underway.players[0].distance>0);
  const finished=await until(a,m=>m.type==='state'&&m.phase==='finished',22000);
  const otherFinished=await until(b,m=>m.type==='state'&&m.phase==='finished',2000);
  assert.equal(finished.winner,created.you);assert.equal(otherFinished.winner,created.you);
  assert.ok(finished.players[0].finishTime<finished.players[1].finishTime);
  assert.ok(finished.players.every(p=>p.finishTime!==null&&p.distance===402));
  console.log('Race times: '+finished.players.map(p=>p.name+' '+p.finishTime.toFixed(3)+'s').join(', '));
  clearInterval(timer);timer=null;
  a.messages.length=0;b.messages.length=0;
  a.send('ready',{ready:true});b.send('ready',{ready:true});
  await until(a,m=>m.type==='state'&&m.phase==='countdown');
  b.ws.close();
  const returned=await until(a,m=>m.type==='state'&&m.phase==='lobby'&&m.players.length===1);
  assert.equal(returned.players[0].ready,false);
 }finally{clearInterval(timer);for(const c of clients)c.ws.close();server.kill();}
});
