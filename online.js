// WebSocket transport for the original game. Server owns the race simulation.
const DEFAULT_BACKEND = 'nocturnal-drag-racing-multiplayer.onrender.com';
export class OnlineRace {
  constructor(onMessage,onStatus){
    this.onMessage=onMessage; this.onStatus=onStatus; this.ws=null; this.connecting=null;
    this.lastInputAt=0;
  }
  endpoint(){
    const local = ['localhost','127.0.0.1','::1'].includes(location.hostname);
    const sameService = location.hostname===DEFAULT_BACKEND;
    const host = local || sameService ? location.host : DEFAULT_BACKEND;
    return (local && location.protocol==='http:'?'ws://':'wss://')+host+'/race';
  }
  connect(){
    if(this.ws?.readyState===WebSocket.OPEN)return Promise.resolve();
    if(this.connecting)return this.connecting;
    this.onStatus('Connecting to multiplayer server…');
    this.connecting=new Promise((resolve,reject)=>{
      const ws=new WebSocket(this.endpoint());this.ws=ws;
      const timer=setTimeout(()=>{
        if(ws.readyState!==WebSocket.OPEN){ws.close();reject(new Error('Server connection timed out. Try again.'));}
      },60000);
      ws.addEventListener('open',()=>{clearTimeout(timer);this.onStatus('Connected. Create or join a room.');resolve();});
      ws.addEventListener('message',event=>{try{this.onMessage(JSON.parse(event.data));}catch(e){console.error('Multiplayer message:',e);}});
      ws.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Unable to connect. The server may be waking up; try again.'));});
      ws.addEventListener('close',()=>{clearTimeout(timer);if(this.ws!==ws)return;this.ws=null;this.connecting=null;this.onStatus('Disconnected from multiplayer server.');this.onMessage({type:'disconnected'});reject(new Error('Connection closed. Try again.'));});
    }).finally(()=>{this.connecting=null;});
    return this.connecting;
  }
  async command(type,data={}){await this.connect();this.send(type,data);}
  send(type,data={}){if(this.ws?.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify({type,...data}));}
  input(data,now){if(now-this.lastInputAt<45)return;this.lastInputAt=now;this.send('input',data);}
  close(){const ws=this.ws;this.ws=null;this.connecting=null;if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({type:'leave'}));}ws?.close();}
}
