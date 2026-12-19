import {stage,resetStage,filmSky} from './opening.js';
import * as T from 'three';
import {camera,mainGroup,controls} from './scene.js';
import {STATE,CONFIG} from './config.js';
import {star,celebrate} from './tree.js';
import {instancedMeshes} from './particle.js';
import {getPhotoItems} from './photos.js';
import {playChime,playGather} from './audio.js';
import {createGlowTexture} from './utils.js';

const $=s=>document.querySelector(s),rand=Math.random,clamp=x=>Math.max(0,Math.min(x,1));
let veil,overlay,g,trail,cloud,lastFrame=0,nameAge=10,now=0,shots=[],meteors=[],msgTimer,opening=false;
const stars=Array.from({length:105},()=>[rand(),rand()*.52,rand()*6]);
export function message(text,ms=3400){
    const label=$('#wish');
    clearTimeout(msgTimer);
    label.classList.toggle('blessing',Array.isArray(text));
    if(Array.isArray(text)){
        label.replaceChildren(...text.map(line=>{
            const span=document.createElement('span');
            span.textContent=line;
            return span;
        }));
    }else label.textContent=text;
    label.hidden=false;
    label.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none',offset:.18},{opacity:1,offset:.82},{opacity:0}],{duration:ms});
    msgTimer=setTimeout(()=>label.hidden=true,ms);
}
export function initMagic(){
    overlay=$('#skyFX');g=overlay.getContext('2d');
    function resize(){
        const d=Math.min(1.5,devicePixelRatio);
        overlay.width=innerWidth*d;overlay.height=innerHeight*d;g.setTransform(d,0,0,d,0,0);
    }
    resize();window.addEventListener('resize',resize);
    const c=document.createElement('canvas');c.width=600;c.height=210;
    const ctx=c.getContext('2d');ctx.font='bold 178px KaiTi, STKaiti, serif';ctx.textAlign='center';ctx.fillText('秦梦婷',300,166);
    const data=ctx.getImageData(0,0,600,210).data,letters=[];
    for(let i=0;i<data.length;i+=4)if(data[i+3]>130)letters.push(i/4);
    const geo=new T.BufferGeometry(),pos=[],glyph=[],seed=[];
    for(let i=0;i<(CONFIG.activeQuality==='low'?5200:10000);i++){
        const p=letters[Math.floor(rand()*letters.length)]||0;
        glyph.push(p%600/300-1,.35-Math.floor(p/600)/300,rand()-.5);
        const u=Math.sqrt(rand()),a=rand()*6.283;
        pos.push(u*8*Math.cos(a),12-21*u,u*8*Math.sin(a));seed.push(rand());
    }
    for(const [k,v] of Object.entries({position:pos,glyph,seed}))geo.setAttribute(k,new T.Float32BufferAttribute(v,k==='seed'?1:3));
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
        uniforms:{phase:{value:0},letters:{value:0},fade:{value:1},tick:{value:0},dot:{value:createGlowTexture()}},
        vertexShader:`attribute vec3 glyph;attribute float seed;uniform float phase,letters,tick; varying float light;
        void main(){
            float t=smoothstep(0.,1.,clamp(phase*1.34-seed*.34,0.,1.));
            float a=(1.-t)*(7.+seed*5.);vec3 p=position;
            p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz*(2.-t);
            p.y=mix(-10.+seed*1.1,p.y,t);
            vec4 v=modelViewMatrix*vec4(p,1.);
            if(letters>.5){
                float w=30.*min(.84/projectionMatrix[0][0],1.35/projectionMatrix[1][1]);
                v.xyz=mix(v.xyz,vec3(glyph.xy*w,-30.+glyph.z),t);
            }
            gl_Position=projectionMatrix*v;
            light=.63+.36*sin(tick*3.+seed*74.);
            gl_PointSize=(2.2+2.7*seed)*(1.-letters*.39);
        }`,fragmentShader:`uniform sampler2D dot;uniform float fade; varying float light;
        void main(){gl_FragColor=vec4(1.63,.96,.32,texture2D(dot,gl_PointCoord).a*fade*light*.75);}`});
    cloud=new T.Points(geo,mat);cloud.frustumCulled=false;cloud.renderOrder=99;camera.parent.add(cloud);
    veil=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,
        uniforms:{alpha:{value:0}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform float alpha;void main(){gl_FragColor=vec4(.002,.005,.022,alpha);}'}));
    veil.renderOrder=98;veil.frustumCulled=false;camera.add(veil);
    const tail=new T.BufferGeometry();tail.setAttribute('position',new T.BufferAttribute(new Float32Array(144),3));
    trail=new T.Points(tail,new T.PointsMaterial({map:createGlowTexture(),size:.39,color:0xffd06c,blending:T.AdditiveBlending,transparent:true,depthWrite:false}));
    trail.frustumCulled=false;mainGroup.add(trail);
    $('#skip-film').onclick=finishFilm;
    window.addEventListener('tree:fire',()=>fireworks(5));
    if(!new URLSearchParams(location.search).has('nointro')&&!location.search.match(/mode|demo|help|letter|settings|gallery/)){
        STATE.cine=0;document.body.classList.add('waiting');
    }
}
export function startFilm(){
    document.body.classList.remove('waiting','dim-scene');
    document.body.classList.add('filming');
    STATE.cine=0;lastFrame=performance.now();opening=true;controls.enabled=false;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)finishFilm();
}
function finishFilm(){
    opening=false;resetStage();mainGroup.position.y=0;STATE.cine=9;controls.enabled=true;
    document.body.classList.remove('filming');document.body.style.removeProperty('--title');
    STATE.revealPhotos=true;star.scale.setScalar(1);mainGroup.scale.setScalar(1);
    $('#status-info').textContent='点击开启手势';
    document.querySelector('.subtitle').textContent='双击聚散 · 轻点手掌开启手势';
    setTimeout(()=>document.querySelector('.subtitle').textContent='这个冬天，想送你一棵会发光的树',4400);
}
export function nameMagic(){nameAge=0;playChime();rain(9)}
export function romance(){
    STATE.romance=!STATE.romance;document.body.classList.toggle('romance',STATE.romance);
    STATE.mode=STATE.romance?'HEART':'TREE';STATE.focusTarget=null;rain(12);playChime();
}
export function hitGift(ray){
    if(STATE.mode!=='TREE')return;
    const boxes=instancedMeshes.filter(m=>m.userData.gift);
    for(const obj of boxes)obj.boundingSphere=null;
    const hit=ray.intersectObjects(boxes,false)[0];
    if(!hit)return false;
    const i=hit.instanceId;
    STATE.openBox={i,start:now};playChime();
    setTimeout(()=>{
        if(i%6===1){window.dispatchEvent(new Event('tree:ticket'));return}
        const items=getPhotoItems().filter(x=>!x.record.id.startsWith('preset:card'));
        if(items.length&&rand()<.62){STATE.mode='FOCUS';STATE.focusTarget=items[Math.floor(rand()*items.length)].mesh}
        else message(['愿你被这个冬天温柔以待。','给秦梦婷，藏在雪里的小小惊喜。','愿你每个平凡的日子，都有闪闪发亮的瞬间。','愿你眼里有光，心里有暖。'][i%4]);
        rain(5);
    },540);return true;
}
export function rain(count=22){
    for(let i=0;i<count;i++)meteors.push({t:now+rand()*2,x:.1+rand()*1.3,y:rand()*.34,len:.22+rand()*.28});
}
export function fireworks(count=8){
    for(let i=0;i<count;i++){
        const x=STATE.stageActive?(i%2?.81:.19)+(rand()-.5)*.15:.12+rand()*.76,y=STATE.stageActive?.32+rand()*.21:.13+rand()*.48,t=now+i*.32;
        for(let j=0;j<100;j++){
            const a=j*2.4,v=(j%3+1)*(.07+rand()*.052);
            shots.push({x,y,t,vx:v*Math.cos(a),vy:v*Math.sin(a),life:1.2+rand()*.9});
        }
    }
}
export function dissolve(rect){
    for(let j=0;j<420;j++)shots.push({x:(rect.x+rand()*rect.width)/innerWidth,y:(rect.y+rand()*rect.height)/innerHeight,t:now+rand()*.36,vx:(rand()-.5)*.48,vy:-rand()*.46,life:1+rand()});
}
function sky(){
    const w=innerWidth,h=innerHeight,d=Math.min(w,h);
    g.clearRect(0,0,w,h);g.fillStyle='#fff9db';
    for(const [x,y,s] of stars){
        g.globalAlpha=.48+.44*Math.sin(s+now*(.6+s*.19));g.fillRect(w*x,h*y,.9+s*.18,.9+s*.18);
    }
    if(now>(STATE.nextMeteor||13)){rain(1);STATE.nextMeteor=now+12+rand()*12}
    g.globalCompositeOperation='lighter';
    meteors=meteors.filter(m=>now-m.t<1.14);
    for(const m of meteors){
        const a=now-m.t;if(a<0)continue;
        const x=(m.x-a*m.len)*w,y=(m.y+a*.34)*h;
        g.globalAlpha=Math.sin(a/1.14*Math.PI);
        const dx=w*m.len*.32,dy=h*.108;
        const grad=g.createLinearGradient(x,y,x+dx,y-dy);
        grad.addColorStop(0,'#fff7c2');grad.addColorStop(.15,'#ffc465bc');grad.addColorStop(1,'#ffc46500');
        g.strokeStyle=grad;g.lineWidth=1.8;g.beginPath();g.moveTo(x,y);g.lineTo(x+dx,y-dy);g.stroke();g.fillRect(x-1,y-1,3,3);
    }
    shots=shots.filter(p=>now-p.t<p.life);
    g.strokeStyle='#ffca62';g.lineWidth=1.35;
    for(const p of shots){
        const t=now-p.t;if(t<0)continue;
        const s=1-Math.exp(-t*2.1),x=p.x*w+p.vx*d*s,y=p.y*h+(p.vy*s+.054*t*t)*d;
        g.globalAlpha=1-t/p.life;g.beginPath();g.moveTo(x,y);g.lineTo(x-p.vx*d*.15*(1-s),y-(p.vy*.15*(1-s)+.009*t)*d);g.stroke();g.fillRect(x,y,1.7,1.7);
    }
    g.globalAlpha=1;g.globalCompositeOperation='source-over';
}
document.addEventListener('visibilitychange',()=>{lastFrame=performance.now()});
export function frameMagic(dt){
    now+=dt;STATE.magicTime=now;nameAge+=dt;
    if(opening){
        const stamp=performance.now(),old=STATE.cine;
        const t=STATE.cine=old+(stamp-lastFrame)/1000;
        lastFrame=stamp;
        stage(t);
        if(old<1.65&&t>=1.65)playGather();
        if(old<6&&t>=6){celebrate();playChime();window.dispatchEvent(new Event('tree:wave'))}
        document.body.style.setProperty('--title',clamp((t-7.21)/1.1));
        if(t>=8.9)finishFilm();
    }
    if(STATE.mode!=='SCATTER')nameAge=10;const t=STATE.cine??9,n=nameAge<5;
    veil.visible=n;veil.material.uniforms.alpha.value=.91*clamp(nameAge*2)*clamp(5-nameAge);
    const growth=clamp((t-2.45)/2.68);
    const height=growth*growth*(3-2*growth);
    mainGroup.visible=growth>0&&STATE.mode!=='HEART';
    mainGroup.scale.setScalar(Math.max(.001,height));
    mainGroup.position.y=-9.6*(1-height);
    cloud.visible=n;
    if(cloud.visible){
        const u=cloud.material.uniforms;
        u.tick.value=now;u.phase.value=n?nameAge/1.3:(t-3)/2;u.letters.value=n?1:0;
        u.fade.value=n?clamp(5-nameAge):clamp((5.55-t)*1.8);
    }
    trail.visible=t>=6&&STATE.mode==='TREE';
    const a=trail.geometry.attributes.position;
    for(let i=0;i<a.count;i++){
        const r=(1-i/a.count),v=now*1.65-i*.041;
        a.setXYZ(i,Math.cos(v)*1.65*r,12.48+Math.sin(v)*1.38*r,Math.sin(v*2)*.42);
    }
    a.needsUpdate=true;
    if(STATE.mode!=='HEART'&&STATE.romance){STATE.romance=false;document.body.classList.remove('romance')}
    sky();
    if(opening)filmSky(g,t,innerWidth,innerHeight);
}


