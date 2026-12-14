import * as T from 'three';
import {mainGroup,camera} from './scene.js';
import {STATE} from './config.js';
import {createGlowTexture} from './utils.js';
let shine,ring,fire,burst=3,wave=4,previous;
export function initEffects(halo){
    const c=document.createElement('canvas');c.width=c.height=256;
    const g=c.getContext('2d');g.translate(128,128);
    for(let i=0;i<4;i++){
        const grad=g.createLinearGradient(0,0,126,0);
        grad.addColorStop(0,'#fffde7');grad.addColorStop(1,'transparent');
        g.fillStyle=grad;g.beginPath();g.moveTo(0,-6);g.lineTo(127,0);g.lineTo(0,6);g.fill();g.rotate(Math.PI/2);
    }
    const opt={transparent:true,depthWrite:false,blending:T.AdditiveBlending};
    shine=new T.Sprite(new T.SpriteMaterial({...opt,map:new T.CanvasTexture(c)}));
    shine.position.copy(halo.position);shine.scale.set(8,8,1);mainGroup.add(shine);
    ring=new T.Mesh(new T.RingGeometry(.966,1,128),new T.MeshBasicMaterial({...opt,color:0xffc568,side:T.DoubleSide}));
    ring.rotation.x=-Math.PI/2;ring.position.y=-8;mainGroup.add(ring);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:1200},()=>Math.random()-.5),3));
    fire=new T.Points(geo,new T.PointsMaterial({...opt,map:createGlowTexture(),color:new T.Color(4,2,.48),size:.48}));
    fire.position.set(0,4,-33);camera.add(fire);
    window.addEventListener('tree:wave',()=>wave=0);
    window.addEventListener('tree:fire',()=>{burst=0;fire.rotation.z=Math.random()*6});
}
export function updateEffects(dt,t){
    shine.visible=(STATE.cine??9)>=6&&STATE.mode==="TREE";shine.material.opacity=Math.pow(Math.max(0,Math.cos(t*.88+2)),24);
    if(previous!==STATE.mode)wave=previous&&STATE.mode==='TREE'?-.94:4;
    previous=STATE.mode;wave+=dt;burst+=dt;
    ring.visible=wave>=0&&wave<1.5;
    if(ring.visible){ring.scale.setScalar(2+wave*12);ring.material.opacity=.54*Math.sin(Math.PI*wave/1.5)}
    fire.visible=burst<1.8;
    if(fire.visible){
        fire.position.y=5-3*burst*burst;
        fire.scale.setScalar(15*(1-Math.exp(-3*burst)));
        fire.material.opacity=1-burst/1.8;
    }
}
