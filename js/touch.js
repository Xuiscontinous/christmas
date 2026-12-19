import * as T from 'three';
import {STATE} from './config.js';
import {camera,renderer,controls} from './scene.js';
import {getPhotoItems} from './photos.js';
import {isDemoMode} from './demo.js';
import {star} from './tree.js';
import {rain,romance,nameMagic,hitGift} from './magic.js';
import {favorite} from './photos.js';

let last,viewer,prior,auto,zoom=1,dir=0;
function page(step){
    const items=getPhotoItems();
    if(!items.length||STATE.mode!=='FOCUS')return;
    const i=items.findIndex(it=>it.mesh===STATE.focusTarget);
    dir=step;STATE.focusTarget=items[(i+step+items.length)%items.length].mesh;
}
function stop(){clearInterval(auto);auto=null}
function close(){stop();STATE.mode='TREE';STATE.focusTarget=null}
function scalePhoto(value){
    zoom=T.MathUtils.clamp(value,1,3.5);
    const img=viewer.querySelector('img');if(img)img.style.transform='scale('+zoom+')';
}
export function syncFocus(){
    const target=STATE.mode==='FOCUS'&&STATE.focusTarget;
    if(last===target)return;
    const old=last;last=target;viewer.hidden=!target;
    if(!target){stop();viewer.replaceChildren();return}
    const item=getPhotoItems().find(i=>i.mesh===target);
    if(!item)return;
    const rec=item.record;
    viewer.innerHTML='<div class="leaf"><div class="front"><div class="frame"><img draggable="false" alt="圣诞回忆"></div><div class="caption"><span></span><time></time></div></div><div class="reverse"></div></div><div class="tools"><button title="上一张">‹</button><button></button><button></button><button title="下一张">›</button><button title="关闭">×</button></div>';
    const leaf=viewer.querySelector('.leaf'),img=leaf.querySelector('img');
    img.src=window.giftImages?.find(i=>'./images/'+i.name===rec.src)?.src||rec.src;
    leaf.querySelector('span').textContent=rec.note||''; leaf.classList.toggle('long-note',(rec.note||'').length>26);
    leaf.querySelector('time').textContent=rec.date||'';
    leaf.querySelector('.reverse').textContent=rec.back||'这张照片背面还空着。\n在相册中点「寄语」，就可以写下留言。';
    const [prev,show,fav,next,exit]=viewer.querySelectorAll('button');
    const paint=()=>{show.textContent=auto?'暂停':'自动播放';fav.textContent=rec.favorite?'★ 已收藏':'☆ 收藏'};
    paint();prev.onclick=()=>page(-1);next.onclick=()=>page(1);exit.onclick=close;
    show.onclick=()=>{if(auto)stop();else auto=setInterval(()=>{if(!document.hidden&&document.querySelector('#letter').hidden)page(1)},4300);paint()};
    fav.onclick=()=>{favorite(item);paint()};
    const points=new Map();let first,pinch,base,offset=[0,0],multi=false;
    const distance=()=>{const [a,b]=points.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)};
    zoom=1;
    leaf.onpointerdown=e=>{
        leaf.setPointerCapture(e.pointerId);points.set(e.pointerId,e);
        if(points.size===1){multi=false;first=e}
        if(points.size===2){multi=true;pinch=Math.max(1,distance());base=zoom}
    };
    leaf.onpointermove=e=>{
        if(!points.has(e.pointerId))return;
        points.set(e.pointerId,e);
        if(points.size===2)scalePhoto(base*distance()/pinch);
        if(points.size===1&&zoom>1&&!multi){
            const x=T.MathUtils.clamp(offset[0]+e.clientX-first.clientX,-img.width*(zoom-1)/2,img.width*(zoom-1)/2);
            const y=T.MathUtils.clamp(offset[1]+e.clientY-first.clientY,-img.height*(zoom-1)/2,img.height*(zoom-1)/2);
            img.style.transform='translate('+x+'px,'+y+'px) scale('+zoom+')';
        }
    };
    leaf.onpointercancel=e=>{points.delete(e.pointerId);multi=true};
    leaf.onpointerup=e=>{
        points.delete(e.pointerId);if(multi){offset=[0,0];return}
        const x=e.clientX-first.clientX,y=e.clientY-first.clientY;
        if(zoom>1){
            if(Math.hypot(x,y)<9){scalePhoto(1);offset=[0,0]}
            else{const m=new DOMMatrix(getComputedStyle(img).transform);offset=[m.e,m.f]}
        }else if(Math.abs(x)>40&&Math.abs(x)>Math.abs(y))page(-Math.sign(x));
        else if(Math.hypot(x,y)<10){leaf.classList.toggle('turned');stop();paint()}
    };
    leaf.onwheel=e=>{e.preventDefault();scalePhoto(zoom*Math.exp(-e.deltaY*.002))};
    const pos=target.getWorldPosition(new T.Vector3()).project(camera);
    const dx=T.MathUtils.clamp(pos.x,-1,1)*innerWidth/2,dy=-T.MathUtils.clamp(pos.y,-1,1)*innerHeight/2;
    viewer.animate([{opacity:.1,transform:old?'perspective(800px) translateX('+dir*80+'px) rotateY('+dir*68+'deg)':'translate('+dx+'px,'+dy+'px) rotate(-18deg) scale(.09)'},{opacity:1,transform:'none'}],{duration:old?460:740,easing:'cubic-bezier(.18,.78,.2,1)'});
}
export function initTouch(){
    viewer=document.createElement('div');viewer.id='memory';viewer.hidden=true;document.body.append(viewer);
    document.getElementById('star-trigger').addEventListener('click',()=>rain());
    const el=renderer.domElement,ray=new T.Raycaster(),fingers=new Set();
    let down,timer,hold,series=[],sceneMoved;
    const onTree=e=>{
        const pt=new T.Vector3(0,1,0).applyMatrix4(star.parent.matrixWorld).project(camera);
        const r=innerHeight/(2*Math.tan(camera.fov*Math.PI/360)*camera.position.length());
        return Math.abs(e.clientX-(1+pt.x)*innerWidth*.5)<10*r&&Math.abs(e.clientY-(1-pt.y)*innerHeight*.5)<13*r;
    };
    el.addEventListener('pointerdown',e=>{
        if(isDemoMode()||document.body.classList.contains('filming'))return;
        fingers.add(e.pointerId);clearTimeout(hold);sceneMoved=false;
        down=fingers.size===1?e:null;
        if(!down){clearTimeout(timer);prior=null;series=[];return}
        if(onTree(e)&&STATE.mode!=='FOCUS')hold=setTimeout(()=>{down=null;series=[];romance()},3000);
    },true);
    el.addEventListener('pointermove',e=>{
        if(down&&Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>12){clearTimeout(hold);sceneMoved=true}
    });
    el.addEventListener('pointercancel',e=>{clearTimeout(hold);fingers.delete(e.pointerId);down=null});
    el.addEventListener('pointerup',e=>{
        fingers.delete(e.pointerId);clearTimeout(hold);
        if(!down||sceneMoved||isDemoMode())return;
        const dx=e.clientX-down.clientX,dy=e.clientY-down.clientY,duration=e.timeStamp-down.timeStamp;down=null;
        if(STATE.mode==='FOCUS'&&Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.35){page(-Math.sign(dx));return}
        if(duration>440||Math.hypot(dx,dy)>10)return;
        clearTimeout(timer);
        if(STATE.mode==='FOCUS'){close();return}
        series=series.filter(p=>e.timeStamp-p.timeStamp<1700&&Math.hypot(e.clientX-p.clientX,e.clientY-p.clientY)<60);
        if(onTree(e))series.push(e);
        if(series.length>=5){
            series=[];prior=null;STATE.mode='SCATTER';nameMagic();return;
        }
        if(prior&&e.timeStamp-prior.timeStamp<320&&Math.hypot(e.clientX-prior.clientX,e.clientY-prior.clientY)<36){
            STATE.mode=STATE.mode==='TREE'?'SCATTER':'TREE';
            STATE.focusTarget=null;STATE.revealPhotos=true;prior=null;return;
        }
        prior=e;
        const rect=el.getBoundingClientRect();
        const point=new T.Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
        ray.setFromCamera(point,camera);
        const s=star.getWorldPosition(new T.Vector3()).project(camera);
        const isStar=star.visible&&Math.hypot((point.x-s.x)*rect.width,(point.y-s.y)*rect.height)<56;
        const hit=ray.intersectObjects(getPhotoItems().map(i=>i.mesh),false)[0]?.object;
        const mode=STATE.mode;
        timer=setTimeout(()=>{
            prior=null;if(mode!==STATE.mode)return;
            if(isStar){window.dispatchEvent(new Event('tree:concert'));rain();return}
            if(hit?.parent&&hit.visible){STATE.mode='FOCUS';STATE.focusTarget=hit}
            else hitGift(ray);
        },325);
    });
    el.addEventListener('pointerdown',()=>{if(STATE.mode==='FOCUS')controls.enableRotate=false},true);
    window.addEventListener('pointerup',()=>controls.enableRotate=true);
    window.addEventListener('pointercancel',()=>controls.enableRotate=true);


    const box=document.querySelector('#webcam-wrapper');
    let drag, moved=false, right=true, fraction=1;
    function place(x,y){
        const style=getComputedStyle(box);
        const l=parseFloat(style.marginLeft)+10,r=innerWidth-box.offsetWidth-parseFloat(style.marginRight)-10;
        const t=parseFloat(style.marginTop)+10,b=Math.max(t,innerHeight-100-box.offsetHeight-parseFloat(style.marginBottom));
        if(x!=null){right=x>(l+r)/2; fraction=T.MathUtils.clamp((y-t)/Math.max(1,b-t),0,1)}
        box.style.left=((x==null?(right?r:l):T.MathUtils.clamp(x,l,r))-parseFloat(style.marginLeft))+'px';
        box.style.top=(t+fraction*(b-t)-parseFloat(style.marginTop))+'px';
    }
    box.onpointerdown=e=>{
        moved=false;drag=e;box.setPointerCapture(e.pointerId);
    };
    box.onpointermove=e=>{
        if(!drag)return;
        const dx=e.clientX-drag.clientX,dy=e.clientY-drag.clientY;
        if(Math.hypot(dx,dy)>6)moved=true;
        if(moved)place(e.clientX-box.offsetWidth/2,e.clientY-box.offsetHeight/2);
    };
    box.onpointerup=box.onpointercancel=()=>{drag=null;place()};
    box.addEventListener('click',e=>{
        if(moved){e.stopImmediatePropagation();return}
        if(document.body.classList.contains('camera-on')){box.classList.toggle('mini');place()}
    },true);
    window.addEventListener('resize',()=>place());place();
}



