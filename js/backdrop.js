import {STATE} from './config.js';
import * as THREE from 'three';
let panel,cam,last=0;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
export function createBackdrop(camera){
 cam=camera;
 const material=new THREE.ShaderMaterial({
 uniforms:{film:{value:1},sky:{value:null},time:{value:0}},
 depthWrite:false,depthTest:false,
 vertexShader:'varying vec2 coord; void main(){coord=uv; gl_Position=vec4(position.xy,1.,1.);}',
 fragmentShader:`uniform float film; uniform sampler2D sky; uniform float time; varying vec2 coord;
 void main(){
 vec2 p=coord;
 float m=smoothstep(.48,.68,p.y)*smoothstep(0.,.12,1.-p.y);
 p.y+=m*(.018*sin(p.x*7.+time*.21)+.009*sin(p.x*14.-time*.32));
 p.x+=.014*m*sin(time*.15+p.y*5.)*sin(p.x*3.14159);
 vec3 col=texture2D(sky,p).rgb;
 // Two drifting curtains over a dark horizon
 col *= vec3(.035,.055,.115);
 float x=p.x*12.+time*.15;
 float strands=.42+.085*sin(x*53.)+.054*cos(x*127.)+.062*cos(x*83.);
 for(int i=0;i<2;i++){
    float u=float(i);
    float arc=.707+.09*sin(x*.87+u*2.8)+.047*cos(x*1.38+u*3.9+time*.16);
    float h=p.y-arc;
    float band=exp(-abs(h)*158.)*.65+exp(-abs(h)*38.)*.34;
    float curtain=exp(-abs(h)*18.)*smoothstep(-.012,.018,h)*strands;
    col+=mix(vec3(.004,.32,.68),vec3(.014,.09,.62),u)*(band+curtain)*(.44+.26*sin(1.6*x+u*3.));
 }
 gl_FragColor=vec4(col*film,1.);
 }`
 });
 panel=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
 panel.frustumCulled=false;panel.renderOrder=-1000;camera.add(panel);layoutBackdrop();
}
export function updateBackdrop(dt){if(panel)panel.material.uniforms.film.value=.17+.83*THREE.MathUtils.smoothstep(STATE.cine??9,3.3,7.3);if(panel&&!reduced.matches)panel.material.uniforms.time.value+=dt}
export function layoutBackdrop(){
 if(!panel||Math.abs(cam.aspect-last)<.02)return;
 last=cam.aspect;
 const u=panel.material.uniforms.sky;
 u.value?.dispose();u.value=new THREE.CanvasTexture(paint(last));u.value.colorSpace=THREE.SRGBColorSpace;
}
function paint(aspect){
 const canvas=document.createElement('canvas'),H=canvas.height=1080,W=canvas.width=Math.min(3072,Math.round(1080*aspect));
 const c=canvas.getContext('2d'),r=mulberry32(1225);
 function grad(y,h,colors){let g=c.createLinearGradient(0,y,0,y+h);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g}
 function glow(x,y,w,h,color){c.save();c.translate(x,y);c.scale(w,h);let g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,color);g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()}
 c.fillStyle=grad(0,800,['#071535','#132b57','#193960','#42648b','#ffc799']);c.fillRect(0,0,W,H);
 c.globalCompositeOperation='lighter';
 for(let i=0;i<3;i++){
 const tmp=document.createElement('canvas');tmp.width=W;tmp.height=H;let b=tmp.getContext('2d');
 for(let x=0;x<W;x++){
 let u=x/W,t=u*6.28, y=i===0?240+120*Math.sin(t*1.12+.4)+28*Math.sin(t*2.9):i===1?250-130*Math.cos(t*.97-.7)+38*Math.sin(2*t+.8):350+65*Math.sin(t*1.6-1);
 let l=190+90*Math.sin(t*2.2+i)+70*r(),a=(.46+.36*Math.cos(t+i*.55)+.12*Math.sin(22*t)+r()*.23)*(i===2?.48:.74);
 let rgb=i===2?'146,98,255':i?'44,242,157':'62,178,254';
 let g=b.createLinearGradient(0,y-l,0,y+55);
 for(let [s,k] of [[0,0],[.48,.15],[.76,.48],[.82,.75],[1,0]])g.addColorStop(s,'rgba('+rgb+','+Math.max(0,k*a)+')');
 b.fillStyle=g;b.fillRect(x,y-l,1,l+56)}
 for(let [blur,alpha] of [[30,.66],[5,.52],[0,.31]]){c.filter='blur('+blur+'px)';c.globalAlpha=alpha;c.drawImage(tmp,0,0)}
 c.filter='none';c.globalAlpha=1}
 for(let i=0;i<W*.43;i++){let x=r()*W,y=r()*625,s=.3+r()**5*2;c.fillStyle='rgba(215,235,255,'+(.2+r()*.7)+')';c.beginPath();c.arc(x,y,s,0,7);c.fill();if(s>1.95)glow(x,y,12,12,'#90bfff80')}
 c.globalCompositeOperation='source-over';
 glow(.82*W,173,126,126,'#b4e5ff66');
 c.fillStyle='#ffefd1';c.beginPath();c.arc(.82*W,173,25,1.12,4.12);c.bezierCurveTo(.82*W-14,173,.82*W-9,188,.82*W+11,196);c.fill();
 for(let k=0;k<3;k++){
 let y=585+k*65; c.beginPath();c.moveTo(0,820);
 for(let x=0;x<=W+3;x+=3){let t=x/125+k*3;c.lineTo(x,y-52*Math.cos(x/W*6.28)+38*Math.sin(t)+18*Math.cos(3*t)+9*Math.sin(6*t)+5*r())}
 c.lineTo(W,820);c.fillStyle=grad(y-108,195,[['#93b8db','#436397'],['#416c99','#253f6c'],['#224671','#182e53']][k]);c.fill();
 glow(W*.5,y+45,W*.72,110,'#8ec9eb88')}
 function pine(x,y,h,tone){
 c.save();c.translate(x,y-h);c.scale(h,h);
 for(let j=0;j<11;j++){let v=j/13,w=(.02+v*.23)*(.69+.37*r());
 for(let side of [-1,1]){c.fillStyle=tone;c.beginPath();c.moveTo(0,v-.07);for(let a=1;a<=7;a++)c.lineTo(side*w*a/7,v+a*.017+r()*.038);c.lineTo(0,v+.24);c.fill();
 c.fillStyle='rgba(166,207,238,.34)';c.beginPath();c.moveTo(0,v-.03);c.lineTo(side*w,v+.13);c.lineTo(side*w*.5,v+.096);c.fill()}}
 c.restore()}
 for(let k=0;k<3;k++)for(let x=-10;x<W+30;x+=4+r()*22)pine(x,759+k*19+12*Math.sin(x*.02),(24+r()*58+k*13)*(1+.31*Math.sin(.022*x)),['#34537a','#193552','#0d223d'][k]);
 c.fillStyle=grad(786,294,['#739dc0','#365d89','#1d365c','#0c1e3b']);c.beginPath();c.moveTo(0,H);for(let x=0;x<=W+5;x+=5)c.lineTo(x,782+10*Math.sin(x*.008)+6*Math.sin(x*.019));c.lineTo(W,H);c.fill();
 for(let i=0;i<80;i++)glow(r()*W,802+r()*240,30+r()*290,3+r()*15,'#afd9ff20');
 for(let side of [0,1])for(let j=0;j<8;j++){let x=side*W+(side?-1:1)*r()*W*.15;pine(x,785+r()*28,50+r()*128,'#0b213a')}
 for(let edge of [0,W])glow(edge,830,W*.17,29,"#afd5f884");glow(W*.5,870,Math.min(W*.61,540),116,'#fec17ba9');
 for(let i=0;i<1800;i++){let x=r()*W,y=795+r()*285;c.fillStyle='rgba(255,240,209,'+r()*.45+')';c.fillRect(x,y,r()*3,1)}
 return canvas;
}
function mulberry32(a) {
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
