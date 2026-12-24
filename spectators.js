// Standalone lightweight procedural spectator model. No GLB or embedded asset.
window.createNocturnalSpectator=function(THREE,scene,x,y,z,side){
 const rnd=Math.random;
 const colors=[0x3ab5ef,0xf9c63a,0xeb6a6a,0xeeeeee,0x3ee0b0,0x995ee8,0xff8a40];
 const skins=[0xf1bd8b,0x9b623e,0xe0a474,0x68432f,0xc28b65];
 const hairs=[0x211b1b,0x573923,0xb68b55,0x101015,0x8b4937];
 const choose=a=>a[Math.floor(rnd()*a.length)];
 const material=c=>new THREE.MeshStandardMaterial({color:c,roughness:.83});
 const shirt=material(choose(colors)),skin=material(choose(skins)),pants=material(choose([0x27364d,0x1c222d,0x77746a,0x344b63])),hair=material(choose(hairs));
 const shoe=material(choose([0x202027,0xe8e8e8,0x393e47]));
 const dark=material(0x171c24),white=material(0xf5f5f5);
 const group=new THREE.Group();group.position.set(x,y,z);
 // Seated sideways toward track. Body rotation stays fixed while head turns.
 group.rotation.y=side>0?Math.PI/2:-Math.PI/2;
 const sphere=new THREE.SphereGeometry(1,10,8), cyl=new THREE.CylinderGeometry(1,1,1,9);
 const add=(parent,geo,mat,x,y,z,sx,sy,sz)=>{
  const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);parent.add(mesh);return mesh;
 };
 // Seat is y=0, upright torso and short neck; head pivot follows car.
 add(group,sphere,pants,0,.13,0,.19,.14,.16);
 add(group,cyl,shirt,0,.48,0,.20,.34,.145);
 add(group,sphere,shirt,0,.76,0,.235,.085,.155);
 add(group,cyl,skin,0,.83,0,.065,.085,.065);
 const head=new THREE.Group();head.position.set(0,.87,0);group.add(head);
 add(head,sphere,skin,0,.17,0,.15,.18,.14);
 add(head,sphere,hair,0,.315,-.015,.157,.06,.15);
 add(head,sphere,hair,0,.23,-.11,.14,.11,.055);
 for(let e of [-1,1]){
  add(head,sphere,white,e*.055,.19,.135,.024,.019,.011);
  add(head,sphere,dark,e*.055,.19,.147,.011,.013,.007);
 }
 add(head,sphere,skin,0,.12,.145,.025,.03,.03);
 add(head,sphere,material(0x743f40),0,.065,.13,.038,.011,.01);
 if(rnd()<.22){add(head,cyl,material(choose(colors)),0,.35,0,.17,.05,.16)}
 const arms=[];
 for(let sign of [-1,1]){
  const arm=new THREE.Group();arm.position.set(sign*.24,.69,0);group.add(arm);
  add(arm,cyl,shirt,0,-.12,0,.083,.17,.08);
  add(arm,cyl,skin,0,-.31,.12,.065,.15,.067);
  add(arm,sphere,skin,0,-.41,.19,.075,.06,.075);
  arms.push(arm);
 }
 for(let sign of [-1,1]){
  // Thighs forward on the bench, shins hanging over the front edge.
  add(group,cyl,pants,sign*.105,.12,.26,.085,.10,.31);
  add(group,cyl,pants,sign*.105,-.19,.53,.077,.24,.075);
  add(group,sphere,shoe,sign*.105,-.40,.58,.105,.065,.15);
 }
 const height=.92+rnd()*.14;group.scale.setScalar(height);
 scene.add(group);
 return {root:group,head,arms,side,phase:rnd()*Math.PI*2,focus:rnd()<.5?'player':'opponent',switchAt:rnd()*4500};
};
