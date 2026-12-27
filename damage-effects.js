import * as THREE from 'three';

// Lightweight billboard particles, shared textures and bounded particle counts.
function texture(kind){
  const c=document.createElement('canvas');c.width=c.height=128;
  const g=c.getContext('2d');
  if(kind==='smoke'){
    for(let i=0;i<14;i++){
      const x=30+Math.random()*68,y=28+Math.random()*72,r=24+Math.random()*30;
      const grad=g.createRadialGradient(x,y,0,x,y,r);
      grad.addColorStop(0,'rgba(195,195,195,.25)');grad.addColorStop(.46,'rgba(165,165,165,.23)');grad.addColorStop(1,'rgba(90,90,90,0)');
      g.fillStyle=grad;g.fillRect(0,0,128,128);
    }
  }else{
    const grad=g.createRadialGradient(64,64,0,64,64,64);
    if(kind==='fire'){grad.addColorStop(0,'rgba(255,255,220,1)');grad.addColorStop(.21,'rgba(255,245,100,1)');grad.addColorStop(.46,'rgba(255,142,12,.9)');grad.addColorStop(.72,'rgba(255,47,0,.5)');grad.addColorStop(1,'rgba(255,0,0,0)');}
    else {grad.addColorStop(0,'rgba(255,255,240,1)');grad.addColorStop(.36,'rgba(255,210,85,1)');grad.addColorStop(1,'rgba(255,95,10,0)');}
    g.fillStyle=grad;g.fillRect(0,0,128,128);
  }
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
export class DamageEffects {
  constructor(scene,onExplosion=()=>{}){
    this.scene=scene;this.onExplosion=onExplosion;this.textures={smoke:texture('smoke'),fire:texture('fire'),spark:texture('spark')};
    this.particles=[];this.lights=[];this.records=[{smoke:0,fire:0,exploded:false},{smoke:0,fire:0,exploded:false}];
  }
  reset(){
    for(const p of this.particles){this.scene.remove(p.sprite);p.sprite.material.dispose();}
    for(const l of this.lights)this.scene.remove(l.light);
    this.particles.length=0;this.lights.length=0;
    for(const rec of this.records){rec.smoke=0;rec.fire=0;rec.exploded=false;}
  }
  spawn(kind,position,velocity,size,life,grow,opacity=1){
    if(this.particles.length>=220)return;
    const material=new THREE.SpriteMaterial({map:this.textures[kind],color:kind==='smoke'?0x777b80:0xffffff,
      transparent:true,opacity,depthWrite:false,blending:kind==='smoke'?THREE.NormalBlending:THREE.AdditiveBlending,toneMapped:false,
      rotation:Math.random()*Math.PI*2});
    const sprite=new THREE.Sprite(material);sprite.position.copy(position);sprite.scale.setScalar(size);this.scene.add(sprite);
    this.particles.push({sprite,velocity,size,life,age:0,grow,opacity,kind,spin:(Math.random()-.5)*1.2});
  }
  enginePoint(car){
    car.updateMatrixWorld();
    return car.localToWorld(new THREE.Vector3((Math.random()-.5)*.8,.95+Math.random()*.2,-1.25+(Math.random()-.5)*.65));
  }
  emitSmoke(car,damage){
    this.spawn('smoke',this.enginePoint(car),new THREE.Vector3((Math.random()-.5)*1.05,1.45+Math.random()*1.3,.55+Math.random()*.85),
      .7+Math.random()*.55,1.45+Math.random()*.65,1.65,damage>=95?.8:.58);
  }
  emitFire(car){
    this.spawn('fire',this.enginePoint(car),new THREE.Vector3((Math.random()-.5)*2,1.6+Math.random()*2.6,(Math.random()-.5)*1.2),
      .45+Math.random()*.55,.36+Math.random()*.24,1.2,.9);
  }
  explode(car){
    const origin=car.position.clone();origin.y+=.95;
    this.spawn('fire',origin,new THREE.Vector3(0,1.2,0),3.2,.48,16,1);
    for(let i=0;i<32;i++){
      const a=Math.random()*Math.PI*2,r=3+Math.random()*8;
      const v=new THREE.Vector3(Math.cos(a)*r,2+Math.random()*7,Math.sin(a)*r);
      this.spawn('fire',origin.clone().add(new THREE.Vector3((Math.random()-.5)*.7,Math.random()*.7,(Math.random()-.5)*1.5)),v,
        .65+Math.random()*1.5,.45+Math.random()*.55,3.8,.95);
    }
    for(let i=0;i<23;i++){
      const a=Math.random()*Math.PI*2,r=1+Math.random()*4;
      this.spawn('smoke',origin,new THREE.Vector3(Math.cos(a)*r,2.5+Math.random()*5,Math.sin(a)*r),
        1+Math.random()*1.6,1.7+Math.random()*.9,2.5,.9);
    }
    for(let i=0;i<24;i++){
      const a=Math.random()*Math.PI*2,r=5+Math.random()*13;
      this.spawn('spark',origin,new THREE.Vector3(Math.cos(a)*r,4+Math.random()*7,Math.sin(a)*r),.18+Math.random()*.18,.5+Math.random()*.6,.1,1);
    }
    const light=new THREE.PointLight(0xff751b,42,26,2);light.position.copy(origin);this.scene.add(light);this.lights.push({light,age:0});
    this.onExplosion();
  }
  update(dt,cars,damage){
    for(let i=this.particles.length-1;i>=0;i--){
      const p=this.particles[i];p.age+=dt;
      if(p.age>=p.life){this.scene.remove(p.sprite);p.sprite.material.dispose();this.particles.splice(i,1);continue;}
      if(p.kind==='spark')p.velocity.y-=8*dt;
      p.sprite.position.addScaledVector(p.velocity,dt);
      p.sprite.scale.setScalar(p.size+p.grow*p.age);
      p.sprite.material.rotation+=p.spin*dt;
      p.sprite.material.opacity=p.opacity*Math.pow(1-p.age/p.life,p.kind==='smoke'?.7:1.1);
    }
    for(let i=this.lights.length-1;i>=0;i--){
      const l=this.lights[i];l.age+=dt;l.light.intensity=42*Math.max(0,1-l.age/.45);
      if(l.age>=.45){this.scene.remove(l.light);this.lights.splice(i,1);}
    }
    for(let i=0;i<cars.length;i++){
      const car=cars[i],d=damage[i]||0,rec=this.records[i];
      if(!car||!car.visible||d<50)continue;
      if(d>=100&&!rec.exploded){rec.exploded=true;this.explode(car);}
      rec.smoke+=dt*(d>=95?22:9+(d-50)*.26);
      while(rec.smoke>=1){rec.smoke--;this.emitSmoke(car,d);}
      if(d>=95&&d<100){rec.fire+=dt*36;while(rec.fire>=1){rec.fire--;this.emitFire(car);}}
    }
  }
}
