/* Bangua cinematic 3D environment. All combat entities are fictional game objects. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

export class CinematicScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8db6d0);
    this.scene.fog = new THREE.Fog(0x9bbbc9, 95, 430);
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.1, 900);
    this.camera.position.set(0, 8, 25);
    this.clock = new THREE.Clock();
    this.clouds = [];
    this.enemies = [];
    this.initWorld();
    this.resize();
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
  }
  initWorld() {
    this.scene.add(new THREE.HemisphereLight(0xd9efff, 0x34404a, 2.0));
    const sun = new THREE.DirectionalLight(0xffe0b0, 3.2);
    sun.position.set(-80, 100, 45); this.scene.add(sun);
    const horizon = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), new THREE.MeshBasicMaterial({color:0x9bbdd0, side:THREE.BackSide}));
    this.scene.add(horizon);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200, 60, 60), new THREE.MeshStandardMaterial({color:0x586c5d, roughness:1, metalness:0}));
    ground.rotation.x = -Math.PI/2; ground.position.y = -34; this.scene.add(ground);
    // Distant mountain ridges create a cinematic sense of scale without claiming real terrain geometry.
    for (let ridge=0; ridge<3; ridge++) {
      const group = new THREE.Group();
      for (let i=0;i<24;i++) {
        const h = 12 + Math.random()*32;
        const mesh = new THREE.Mesh(new THREE.ConeGeometry(10+Math.random()*12,h,5), new THREE.MeshStandardMaterial({color: ridge===0?0x52636a:0x64756d, roughness:1}));
        mesh.position.set((i-12)*28, -34+h*.42, -150-ridge*65-Math.random()*20);
        mesh.rotation.y = Math.random()*Math.PI; group.add(mesh);
      }
      this.scene.add(group);
    }
    const cloudMat = new THREE.MeshStandardMaterial({color:0xf2f7fa, roughness:1, transparent:true, opacity:.84});
    for(let i=0;i<42;i++) {
      const g = new THREE.Group();
      for(let j=0;j<5;j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(3+Math.random()*5,10,8), cloudMat);
        puff.position.set((Math.random()-.5)*13, Math.random()*3, (Math.random()-.5)*8); puff.scale.y=.55; g.add(puff);
      }
      g.position.set((Math.random()-.5)*260, 18+Math.random()*42, -40-Math.random()*330);
      this.scene.add(g); this.clouds.push(g);
    }
    // Fictional opposing aircraft silhouettes, generated from simple 3D geometry.
    for(let i=0;i<5;i++) {
      const jet = this.makeJet(0x293744);
      jet.position.set((Math.random()-.5)*90, 5+Math.random()*24, -95-Math.random()*210);
      jet.rotation.y = Math.PI; jet.userData.phase = Math.random()*6.28;
      this.scene.add(jet); this.enemies.push(jet);
    }
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(10,20,16), new THREE.MeshBasicMaterial({color:0xffe0a2}));
    sunDisc.position.set(-115,75,-340); this.scene.add(sunDisc);
  }
  makeJet(color=0x344454) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({color, metalness:.55, roughness:.38});
    const glass = new THREE.MeshStandardMaterial({color:0x65b7d0, metalness:.6, roughness:.12});
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(.55,.8,12,10),mat); fus.rotation.x=Math.PI/2; g.add(fus);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.55,4,10),mat); nose.rotation.x=-Math.PI/2; nose.position.z=-8; g.add(nose);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(17,.24,3.5),mat); wing.rotation.y=.12; wing.position.z=-1; g.add(wing);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(7,.2,2),mat); tail.position.set(0,1,4); g.add(tail);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(.72,12,10),glass); canopy.scale.set(.8,.55,2.2); canopy.position.set(0,.68,-2.3); g.add(canopy);
    const engineMat = new THREE.MeshBasicMaterial({color:0xff8a36});
    for(const x of [-.38,.38]) { const glow=new THREE.Mesh(new THREE.ConeGeometry(.22,2.5,8),engineMat); glow.rotation.x=Math.PI/2; glow.position.set(x,-.05,7); g.add(glow); }
    return g;
  }
  resize() {
    const w=this.canvas.clientWidth||innerWidth, h=this.canvas.clientHeight||innerHeight;
    this.renderer.setSize(w,h,false); this.camera.aspect=w/h; this.camera.updateProjectionMatrix();
  }
  update({speed=600, heading=0, pitch=0, cinematic=true}={}) {
    if(!cinematic) return;
    const t=this.clock.getElapsedTime();
    this.camera.position.x=Math.sin(t*.16)*1.8;
    this.camera.position.y=8+Math.sin(t*.32)*.65+pitch*.018;
    this.camera.rotation.set(-.04-pitch*.0008, Math.sin(t*.12)*.018, -Math.sin(t*.18)*.012);
    this.camera.rotation.y += THREE.MathUtils.degToRad((heading||0)*.015);
    const drift=Math.max(.25,Math.min(2.4,speed/520));
    for(const c of this.clouds) { c.position.z += drift*.24; if(c.position.z>35)c.position.z=-350; }
    for(const e of this.enemies) { e.position.x += Math.sin(t*.65+e.userData.phase)*.055; e.position.y += Math.sin(t*1.2+e.userData.phase)*.018; e.position.z += drift*.13; if(e.position.z>24){e.position.z=-270-Math.random()*80;e.position.x=(Math.random()-.5)*95;} }
    this.renderer.render(this.scene,this.camera);
  }
  destroy(){window.removeEventListener('resize',this.onResize);this.renderer.dispose();}
}
