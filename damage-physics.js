// Shared collision rules used by the solo game and the authoritative online server.
(function(root){
  'use strict';
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const WIDTH=2.15, LENGTH=4.25;
  function damageStage(value){
    return value>=100?'exploded':value>=95?'fire':value>=50?'smoke':'normal';
  }
  function increaseDamage(value,impact,rate,dt){
    value=clamp(Number(value)||0,0,100);
    // Preserve the fire stage instead of letting a large impact skip it.
    if(value<95)return Math.min(95,value+impact+rate*dt);
    return Math.min(100,value+Math.min(impact,0.8)+Math.min(rate,8)*dt);
  }
  function resolveCollision(a,b,dt,contacting=false,fixedB=false){
    if(a.destroyed||b.destroyed||a.finished||b.finished||Math.abs(a.x-b.x)>=WIDTH||Math.abs(a.z-b.z)>=LENGTH)
      return false;
    const relative=Math.abs(a.speed-b.speed)+Math.abs(a.lateral-b.lateral)*.65;
    const impact=contacting?0:7+Math.min(11,relative*.40);
    const rate=15+Math.min(23,relative*.80);
    // The car driving harder into the other car receives a little more damage.
    const sideBias=.12*(Math.abs(a.lateral)-Math.abs(b.lateral))/(Math.abs(a.lateral)+Math.abs(b.lateral)+1);
    const speedBias=.12*(a.speed-b.speed)/(Math.abs(a.speed)+Math.abs(b.speed)+1);
    const bias=clamp(sideBias+speedBias,-.22,.22);
    a.damage=increaseDamage(a.damage,impact*(1+bias),rate*(1+bias),dt);
    b.damage=increaseDamage(b.damage,impact*(1-bias),rate*(1-bias),dt);
    // A modest separation and slowdown prevent the car models occupying the same space.
    const direction=Math.sign(a.x-b.x)||-1;
    const push=Math.max(0,2.06-Math.abs(a.x-b.x));
    a.x=clamp(a.x+direction*push*(fixedB?1:.5),-5.05,5.05);
    if(!fixedB)b.x=clamp(b.x-direction*push*.5,-5.05,5.05);
    const drag=2.5*dt;
    a.speed=Math.max(0,a.speed*(contacting?1:.9)-drag);
    b.speed=Math.max(0,b.speed*(contacting?1:.9)-drag);
    if(a.damage>=100){a.damage=100;a.destroyed=true;a.speed=0;}
    if(b.damage>=100){b.damage=100;b.destroyed=true;b.speed=0;}
    return true;
  }
  const api={resolveCollision,damageStage};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.DragDamage=api;
})(typeof globalThis==='object'?globalThis:this);
