'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');
const {resolveCollision} = require('./damage-physics.js');

const TRACK = 402;
const MAX_RACE_MS = 45000;
const COUNTDOWN_MS = 3350;
const SNAPSHOT_MS = 50;
const MAX_ROOMS = 250;
const codes = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map();
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/online.js', ['online.js', 'text/javascript; charset=utf-8']],
  ['/damage-physics.js', ['damage-physics.js', 'text/javascript; charset=utf-8']],
  ['/damage-effects.js', ['damage-effects.js', 'text/javascript; charset=utf-8']],
  ['/spectators.js', ['spectators.js', 'text/javascript; charset=utf-8']]
]);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, min, max) => Number.isFinite(value) ? clamp(value, min, max) : 0;
const cleanName = value => String(value || 'Driver').replace(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, 16).toUpperCase() || 'DRIVER';
const newInput = () => ({ gas: false, nitro: false, brake: 0, steer: 0 });
const laneX = lane => lane === 0 ? -3.1 : 3.1;
function resetPlayer(player) {
  Object.assign(player, { ready: false, x: laneX(player.lane), z: 0, rotation: 0, speed: 0,
    nitro: 100, steer: 0, lateral: 0, damage:0, destroyed:false, finishTime: null, input: newInput(), lastInputAt: 0 });
}
function code() {
  let value;
  do { value = Array.from(crypto.randomBytes(6), b => codes[b % codes.length]).join(''); } while (rooms.has(value));
  return value;
}
function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 250000) ws.send(JSON.stringify(data));
}
function state(room, player, now = Date.now()) {
  return {
    type: 'state', code: room.code, you: player.id, phase: room.phase, startAt: room.startAt,
    serverTime: now, winner: room.winner, reason:room.reason, elapsed: room.phase === 'race' || room.phase === 'finished'
      ? Math.max(0, (Math.min(now, room.endAt || room.crashAt || now) - room.startAt) / 1000) : 0,
    players: [...room.players.values()].sort((a,b) => a.lane-b.lane).map(p => ({
      id:p.id, name:p.name, lane:p.lane, ready:p.ready, x:p.x, distance:p.z, rotation:p.rotation,
      speed:p.speed, nitro:p.nitro, damage:p.damage, destroyed:p.destroyed, finishTime:p.finishTime
    }))
  };
}
function broadcast(room, now = Date.now()) {
  for (const p of room.players.values()) send(p.ws, state(room, p, now));
}
function addPlayer(ws, room, name) {
  if (room.players.size >= 2) return send(ws, {type:'error', message:'That room is full.'});
  const lane = [...room.players.values()].some(p => p.lane === 0) ? 1 : 0;
  const player = { ws, id: crypto.randomUUID(), name: cleanName(name), lane };
  resetPlayer(player);
  room.players.set(player.id, player);
  ws.room = room;
  ws.player = player;
  broadcast(room);
}
function leave(ws) {
  const room = ws.room;
  if (!room || !ws.player) return;
  room.players.delete(ws.player.id);
  ws.room = ws.player = null;
  if (!room.players.size) { rooms.delete(room.code); return; }
  room.phase = 'lobby'; room.startAt = 0; room.endAt = 0; room.winner = null; room.reason=null;room.crashAt=0;room.contacting=false;
  for (const p of room.players.values()) {
    resetPlayer(p);
    send(p.ws, {type:'notice', message:'Your opponent left. Invite another player using the same room code.'});
  }
  broadcast(room);
}
function start(room, now) {
  for (const p of room.players.values()) resetPlayer(p);
  room.phase = 'countdown'; room.startAt = now + COUNTDOWN_MS;
  room.endAt = 0; room.winner = null; room.reason=null;room.crashAt=0;room.contacting=false;
  broadcast(room, now);
}
function stepPlayer(p, dt, elapsed, now) {
  if (p.finishTime !== null || p.destroyed) return;
  const input = now - p.lastInputAt > 750 ? newInput() : p.input;
  const gas = input.gas;
  const boost = gas && input.nitro && p.nitro > 0;
  const target = gas ? (boost ? 65 : 42) : 0;
  const accel = gas ? (boost ? 18 : 5) : 10;
  p.speed += Math.sign(target-p.speed) * Math.min(Math.abs(target-p.speed), accel*dt);
  if (!gas) p.speed = Math.max(0,p.speed-3*dt);
  if (input.brake > .08) p.speed = Math.max(0, p.speed-(12+input.brake*48)*dt);
  p.nitro = boost ? Math.max(0,p.nitro-28*dt) : Math.min(100,p.nitro+6*dt);
  p.steer += (input.steer-p.steer)*Math.min(1,dt*9);
  const steerFactor = .55+.45*Math.min(1,p.speed/12);
  p.lateral += (p.steer*8.5*steerFactor-p.lateral)*Math.min(1,dt*11);
  p.x = clamp(p.x+p.lateral*dt,-5.05,5.05);
  p.rotation += (-p.steer*.095*steerFactor-p.rotation)*Math.min(1,dt*7);
  const previous = p.z;
  p.z = Math.min(TRACK, p.z+p.speed*dt);
  if (p.z >= TRACK) {
    const fraction = p.speed > 0 ? (TRACK-previous)/(p.speed*dt) : 1;
    p.finishTime = Math.max(0, elapsed - dt + dt*clamp(fraction,0,1));
    p.speed = 0;
  }
}
let lastTick = performance.now();
function tick() {
  const clock = performance.now(), now = Date.now();
  const dt = clamp((clock-lastTick)/1000, 0, .05); lastTick = clock;
  for (const room of rooms.values()) {
    if (room.phase === 'countdown' && now >= room.startAt) room.phase = 'race';
    if (room.phase === 'race') {
      const elapsed = Math.max(0,(now-room.startAt)/1000);
      const racers = [...room.players.values()];
      if(room.crashAt){
        // Freeze the race result long enough for both clients to see the explosion.
        if(now-room.crashAt>=1700){
          room.phase='finished';room.endAt=room.crashAt;broadcast(room,now);
        }
      }else{
        for (const p of racers) stepPlayer(p, Math.min(dt,elapsed),elapsed,now);
        const [a,b]=racers;
        if(a&&b&&a.finishTime===null&&b.finishTime===null){
          room.contacting=resolveCollision(a,b,dt,room.contacting);
          if(a.destroyed||b.destroyed){
            room.crashAt=now;room.reason='crash';
            room.winner=a.destroyed===b.destroyed?null:a.destroyed?b.id:a.id;
            for(const p of racers)p.speed=0;
            broadcast(room,now);
          }
        }else room.contacting=false;
        if(!room.crashAt){
          const completed = racers.filter(p => p.finishTime !== null).sort((a,b)=>a.finishTime-b.finishTime);
          room.winner = completed[0]?.id || null;
          if (racers.every(p => p.finishTime !== null) || now-room.startAt >= MAX_RACE_MS) {
            room.phase='finished';room.endAt=now;room.reason=completed.length?'finish':'timeout';
            broadcast(room,now);
          }
        }
      }
    }
    if ((room.phase === 'countdown' || room.phase === 'race') && now-room.lastBroadcast >= SNAPSHOT_MS) {
      broadcast(room, now); room.lastBroadcast = now;
    }
  }
}
const server = http.createServer((req,res) => {
  const url = new URL(req.url,'http://localhost');
  if (url.pathname === '/health') {
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    return res.end(JSON.stringify({ok:true,rooms:rooms.size}));
  }
  const entry = staticFiles.get(url.pathname);
  if (!entry || !['GET','HEAD'].includes(req.method)) { res.writeHead(404); return res.end('Not found'); }
  const file = path.join(__dirname,entry[0]);
  fs.stat(file,(err,stat)=>{
    if(err){res.writeHead(404);return res.end('Not found');}
    res.writeHead(200,{'Content-Type':entry[1],'Content-Length':stat.size,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    if(req.method==='HEAD')return res.end();
    fs.createReadStream(file).pipe(res);
  });
});
const wss = new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
server.on('upgrade',(req,socket,head)=>{
  if (new URL(req.url,'http://localhost').pathname !== '/race') { socket.destroy(); return; }
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
});
wss.on('connection',ws=>{
  ws.isAlive = true; ws.rateTime = Date.now(); ws.rateCount = 0;
  ws.on('pong',()=>ws.isAlive=true);
  ws.on('error',()=>{});
  ws.on('close',()=>leave(ws));
  ws.on('message',raw=>{
    const now=Date.now();
    if(now-ws.rateTime>=1000){ws.rateTime=now;ws.rateCount=0;}
    if(++ws.rateCount>100)return;
    let msg; try { msg=JSON.parse(raw.toString()); } catch {return;}
    if(!msg||typeof msg.type!=='string')return;
    if(msg.type==='create'){
      if(ws.room) return send(ws,{type:'error',message:'Leave your current room first.'});
      if(rooms.size>=MAX_ROOMS) return send(ws,{type:'error',message:'Server is full. Try again later.'});
      const room={code:code(),players:new Map(),phase:'lobby',startAt:0,endAt:0,winner:null,lastBroadcast:0,reason:null,crashAt:0,contacting:false};
      rooms.set(room.code,room);addPlayer(ws,room,msg.name);return;
    }
    if(msg.type==='join'){
      if(ws.room) return send(ws,{type:'error',message:'Leave your current room first.'});
      const room=rooms.get(String(msg.code||'').toUpperCase().trim());
      if(!room)return send(ws,{type:'error',message:'Room not found. Check the code.'});
      if(room.phase!=='lobby')return send(ws,{type:'error',message:'That race has already started.'});
      addPlayer(ws,room,msg.name);return;
    }
    if(msg.type==='leave'){leave(ws);return;}
    const room=ws.room,p=ws.player;
    if(!room||!p)return;
    if(msg.type==='ready'&&(room.phase==='lobby'||room.phase==='finished')){
      p.ready=!!msg.ready;
      if(room.players.size===2&&[...room.players.values()].every(q=>q.ready))start(room,now);
      else broadcast(room,now);
    }else if(msg.type==='input'&&(room.phase==='countdown'||room.phase==='race')){
      p.input={gas:msg.gas===true,nitro:msg.nitro===true,brake:finite(msg.brake,0,1),steer:finite(msg.steer,-1,1)};
      p.lastInputAt=now;
    }
  });
});
const loop = setInterval(tick,1000/60);
const heartbeat=setInterval(()=>{
  for(const ws of wss.clients){if(!ws.isAlive){ws.terminate();continue;}ws.isAlive=false;ws.ping();}
},30000);
heartbeat.unref();
const port=Number(process.env.PORT||3000);
server.listen(port,'0.0.0.0',()=>console.log('Drag racing multiplayer listening on '+port));
function shutdown(){clearInterval(loop);clearInterval(heartbeat);for(const ws of wss.clients)ws.terminate();server.close(()=>process.exit(0));}
process.on('SIGTERM',shutdown);
process.on('SIGINT',shutdown);
