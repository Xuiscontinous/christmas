import {playChime,musicLevel} from './audio.js';
import {STATE} from './config.js';
const $=s=>document.querySelector(s);
const stage=$('#stage'),g=stage.getContext('2d'),ticket=$('#ticket'),tour=$('#tour');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=x=>Math.min(1,Math.max(0,x));
function ease(x){const v=clamp(x);return v*v*(3-2*v)}
const points=Array.from({length:2600},()=>[Math.random(),Math.random(),Math.random()]);
let continuing=false;
let live=false,heart=false,frame,last=0,time=0,fired=false,delivered=false,hideTimer,previous=0;
function reveal(on,delay=4000){
 clearTimeout(hideTimer);
 tour.classList.toggle('shown',on);
 if(on&&delay)hideTimer=setTimeout(()=>reveal(false),delay);
}
function stop(){
 cancelAnimationFrame(frame);reveal(false);
 if(ticket.open)ticket.close();
 live=false;stage.hidden=true;document.body.classList.remove('live');
 STATE.stageActive=false;STATE.stagePull=0;STATE.stageBlue=0;
}
function show(mode='CONCERT'){
 cancelAnimationFrame(frame);
 STATE.mode=mode;STATE.focusTarget=null;STATE.stageActive=true;STATE.stageStartedAt=performance.now();
 continuing=live;live=true;heart=mode==='BLUEHEART';fired=delivered=false;
 document.body.classList.add('live');stage.hidden=false;
 $('#blue-heart').textContent=heart?'✧ 开场':'♡ 比心';
 reveal(heart,3200);
 time=0;last=0;previous=performance.now();playChime();draw(previous);
}
function openFromStar(){
 if(live)return;
 if(document.body.classList.contains('filming'))$('#skip-film').click();
 show();
}
$('#star-trigger').onclick=openFromStar;
$('#discover').onclick=openFromStar;
$('#lights').onclick=()=>{STATE.mode='TREE';STATE.focusTarget=null;stop()};
$('#blue-heart').onclick=()=>show(heart?'CONCERT':'BLUEHEART');
$('#replay').onclick=()=>show();
stage.onclick=()=>reveal(!tour.classList.contains('shown'));
tour.onfocusin=()=>reveal(true,0);
window.addEventListener('tree:concert',e=>show(e.detail||'CONCERT'));
window.addEventListener('keydown',e=>{
 if(!live||ticket.open)return;
 if(e.key==='Escape')$('#lights').click();
 if(e.key==='Tab')reveal(true,0);
});
document.addEventListener('visibilitychange',()=>{previous=performance.now()});

// Prepaint small halos. Depth, wave phase and audio energy vary independently.
function glowSprite(rgb){
 const c=document.createElement('canvas');c.width=c.height=64;
 const ctx=c.getContext('2d'),grad=ctx.createRadialGradient(32,32,0,32,32,32);
 for(const [r,a] of [[0,1],[.095,.98],[.17,.55],[.38,.19],[1,0]])
   grad.addColorStop(r,'rgba('+rgb+','+a+')');
 ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);return c;
}
const lights=['44,129,255','112,211,255','208,250,255','255,213,146'].map(glowSprite);
function sea(t,w,h,level){
 const amount=ease((t-.5)/3);
 if(!amount)return;
 g.save();
 const haze=g.createLinearGradient(0,h*.73,0,h);
 haze.addColorStop(0,'#04123b00');haze.addColorStop(.6,'#021235c2');haze.addColorStop(1,'#01091dfc');
 g.globalAlpha=amount;g.fillStyle=haze;g.fillRect(0,h*.73,w,h*.27);
 g.globalCompositeOperation='lighter';
 const count=w<600?1350:2500;
 for(let i=0;i<count;i++){
   const [u,v,r]=points[i],z=v*v;
   const lit=ease((t-.75-1.5*z-.8*r-.5*u)*1.1);
   if(!lit)continue;
   const phase=u*11+v*5+t*1.68;
   const x=u*w+Math.sin(phase)*z*9;
   const y=h*(.767+.264*z+.073*Math.sin(u*Math.PI)*(1-z)+.008*Math.sin(phase+r));
   const power=.54+.26*Math.sin(phase+7*r)+.6*level;
   const size=(4+z*z*28)*(1+.36*level)*(.54+r*.8);
   g.globalAlpha=clamp(lit*power*(.95-.53*z*z));
   const sprite=lights[r<.035?3:r<.63?0:r<.9?1:2];
   g.drawImage(sprite,x-size/2,y-size/2,size,size);
   if(z>.67&&r>.83){
     g.globalAlpha*=.2;g.drawImage(sprite,x-size*1.35,y-size*1.35,size*2.7,size*2.7);
   }
 }
 g.restore();
}
function verse(text,y,size,opacity,tint='#fff1d6',spacing=1){
 if(opacity<=0)return;
 g.save();g.globalAlpha=clamp(opacity);g.textAlign='center';g.textBaseline='middle';
 g.letterSpacing=spacing+'px';g.fillStyle=tint;g.shadowBlur=12;g.shadowColor='#001431';
 g.font=size+'px "Songti SC",STSong,SimSun,serif';
 g.fillText(text,innerWidth/2,y,innerWidth*.93);g.restore();
}
function draw(now){
 if(!live)return;
 if(STATE.mode!==(heart?'BLUEHEART':'CONCERT')){stop();return}
 frame=requestAnimationFrame(draw);
 if(now-last<32)return;
 last=now;
 if(!document.hidden&&!ticket.open)time+=Math.min(.25,(now-previous)/1000);
 previous=now;
 const w=innerWidth,h=innerHeight,d=Math.min(devicePixelRatio,1.7);
 if(stage.width!==Math.round(w*d)||stage.height!==Math.round(h*d)){
   stage.width=Math.round(w*d);stage.height=Math.round(h*d);
 }
 g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);
 const still=reduced.matches,t=time,sceneTime=continuing?t+4:t,level=still?0:musicLevel();
 STATE.stillStage=still;
 STATE.stagePull=still?1:ease(sceneTime/2.8)*(heart?1:1-.13*ease((t-17)/3));
 STATE.stageBlue=(still?1:ease(sceneTime/3))*(heart?1:1-ease((t-16.8)/3));
 const fade=still?1:ease(sceneTime/1.6);
 const shade=g.createLinearGradient(0,0,0,h*.47);
 shade.addColorStop(0,'#000a1c72');shade.addColorStop(.54,'#020e2799');shade.addColorStop(1,'#01081700');
 g.globalAlpha=fade;g.fillStyle=shade;g.fillRect(0,0,w,h*.47);g.globalAlpha=1;
 sea(still?5:sceneTime,w,h,level);
 if(!continuing&&!still)verse(STATE.hand.detected?'可以放下手了，音乐会已开始':'轻触画面可显示操作栏',h*.94,13,ease(t/.4)*ease((2.6-t)/.65),'#cde9ff');
 if(heart){blueHeart(still?2:t,w,h);return}
 const size=Math.min(30,w*.046,h*.054);
 const opacity=(a,b)=>still?Number(t>=a&&t<b):ease((t-a)/.82)*ease((b-t)/.82);
 if(t>=1.4&&t<6.1){
   constellation(title,still?2.4:(t-1.4)*.91,w/2,h*.165,Math.min(w*.83,h*.76),false);
   verse('薛之谦  ·  圣诞限定场',Math.min(h*.262,h*.165+Math.min(w*.83,h*.76)*.174),size*.85,opacity(2.5,6),'#ffdfac',3);
 }
 verse('听说你很喜欢薛之谦。',h*.175,size,opacity(5.95,9.55));
 verse('虽然没能把他请来，',h*.242,size,opacity(6.95,9.55));
 verse('但我想把属于他的那片蓝色星海，',h*.175,size,opacity(9.45,13.95));
 verse('搬到你的面前。',h*.242,size,opacity(10.6,13.95));
 verse('今晚，全场只有一位特邀观众。',h*.105,size*.86,opacity(13.9,Infinity),'#ffeac6');
 if(t>15.3)constellation(guest,still?2.5:Math.min(2.7,t-15.3),w/2,h*.228,Math.min(w*.68,h*.63),true);
 if(t>17&&!fired&&!still){fired=true;window.dispatchEvent(new Event('tree:fire'))}
 if(t>21&&!delivered){
   delivered=true;reveal(false);showTicket();
 }
}
// Sample letter shapes once, then move each star independently into the lettering.
function lettering(text,font){
 const c=document.createElement('canvas');c.width=1000;c.height=300;
 const ctx=c.getContext('2d');ctx.font=font;ctx.textAlign='center';ctx.textBaseline='middle';
 if(text.includes('JOKER'))ctx.letterSpacing='13px';
 ctx.fillText(text,500,150,960);
 const pixels=ctx.getImageData(0,0,1000,300).data,stars=[];
 for(let y=1;y<300;y+=4)for(let x=1;x<1000;x+=4){
   if(pixels[(y*1000+x)*4+3]>120)stars.push([x-500,y-150,Math.random(),Math.random()]);
 }
 return {c,stars};
}
const title=lettering('JOKER XUE','125px Georgia,serif');
const guest=lettering('秦梦婷','248px STXingkai, KaiTi, "Kaiti SC", serif');
function constellation(mask,t,cx,cy,width,gold){
 const scale=width/1000;
 g.save();g.translate(cx,cy);g.scale(scale,scale);
 const glow=gold?'#ffa32b':'#209dff';
 g.fillStyle=gold?'#ffe4a2':'#bcf3ff';
 g.globalAlpha=clamp(t*2)*clamp((4.25-t)*1.8);
 const disperse=clamp(t-3.25);
 for(const [x,y,u,v] of mask.stars){
   const f=Math.pow(1-clamp((t-u*.68)/1.23),3)+disperse*disperse;
   const size=1.1+2*v;
   g.fillRect(x+f*(u-.5)*1900,y+f*(v-.5)*1300,size,size);
 }
 g.globalAlpha=clamp((t-1)*2)*clamp((3.65-t)*2.5);
 g.shadowBlur=18;g.shadowColor=glow;
 g.drawImage(mask.c,-500,-150);
 g.restore();
}
for(const [mask,color] of [[title,'#eefcff'],[guest,'#ffe3a1']]){
 const ctx=mask.c.getContext('2d');ctx.globalCompositeOperation='source-in';
 ctx.fillStyle=color;ctx.fillRect(0,0,1000,300);
}
function blueHeart(t,w,h){
 const radius=Math.min(w*.018,h*.008)*(1+.04*Math.sin(4*t));
 g.save();g.translate(w/2,h*.20);
 for(let i=0;i<1900;i++){
   const [u,v,r]=points[i],a=u*2*Math.PI;
   const k=radius*(.96+.09*Math.sin(t*2+u*12)*v-.56*Math.pow(r,6))*clamp((t-v*.42)*1.4);
   const x=k*16*Math.sin(a)**3,y=-k*(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a));
   g.fillStyle=r>.8?'#148bff':v>.48?'#71f2ff':'#2d8aff';
   const size=1.1+2.2*v;
   g.fillRect(x-size/2,y-size/2,size,size);
   if(i%4===0){
     g.fillStyle='#138eff24';g.beginPath();g.arc(x,y,size*3.2,0,Math.PI*2);g.fill();
   }
 }
 g.restore();
}
function showTicket(){
 const c=$('#ticket canvas'),p=c.getContext('2d');
 const gold='#ffda94',ice='#c0e7ff',paper='#fff0cf',navy='#102748';
 let seed=1225;
 const random=()=> (seed=seed*16807%2147483647)/2147483647;
 function label(s,x,y,size,color=paper,font='"Microsoft YaHei",sans-serif'){
   p.fillStyle=color;p.font=size+'px '+font;p.fillText(s,x,y);
 }
 function line(x,y,X,Y,color,width=2){
   p.beginPath();p.moveTo(x,y);p.lineTo(X,Y);p.strokeStyle=color;p.lineWidth=width;p.stroke();
 }
 function star(x,y,r){
   p.beginPath();p.moveTo(x,y-r);p.quadraticCurveTo(x,y,x+r*.75,y);
   p.quadraticCurveTo(x,y,x,y+r);p.quadraticCurveTo(x,y,x-r*.75,y);
   p.quadraticCurveTo(x,y,x,y-r);p.fillStyle=paper;p.fill();
 }
 p.clearRect(0,0,960,1340);p.save();
 p.beginPath();p.roundRect(0,0,960,1340,42);p.clip();
 const sky=p.createLinearGradient(0,0,0,770);
 ['#06142f','#0e2861','#2365ab','#89c6eb','#132744'].forEach((v,i)=>sky.addColorStop(i/4,v));
 p.fillStyle=sky;p.fillRect(0,0,960,1050);
 for(let i=0;i<550;i++){
   p.globalAlpha=random()*.8;p.fillStyle=ice;
   p.fillRect(random()*960,random()*610,1+random()*3,3);
 }
 p.globalAlpha=1;
 for(const [x,y,r] of [[565,212,15],[845,150,11],[104,475,9],[840,465,16],[265,510,13]])star(x,y,r);
 // The two halves of the orbit pass behind and in front of the planet.
 p.save();p.translate(715,318);p.rotate(-.42);
 function ring(a,b,width,color){
  p.beginPath();p.ellipse(0,0,227,42,0,a,b);p.strokeStyle=color;p.lineWidth=width;p.stroke();
 }
 ring(Math.PI,Math.PI*2,4,gold);
 const globe=p.createRadialGradient(-73,-96,0,-28,-25,167);
 ['#fff6d8','#86dcff','#2572ca','#102552'].forEach((v,i)=>globe.addColorStop(i/3,v));
 p.shadowBlur=56;p.shadowColor='#64ddff';p.fillStyle=globe;p.beginPath();p.arc(0,0,139,0,7);p.fill();p.shadowBlur=0;
 ring(0,Math.PI,6,gold);ring(.23,2.92,2,paper);star(148,32,19);p.restore();
 const brush='"STXingkai","华文行楷","Kaiti SC",KaiTi,STKaiti,serif';
 const song='"Songti SC",STSong,SimSun,"Noto Serif CJK SC",serif';
 const roman='"Baskerville Old Face",Baskerville,"Times New Roman",serif';
 function center(text,x,y,size,ink,font,spacing=0){
   p.save();p.textAlign='center';p.letterSpacing=spacing+'px';
   label(text,x+spacing/2,y,size,ink,font);p.restore();
 }
 center('JOKER XUE',199,98,38,paper,roman,6);
 star(370,86,10);
 center('薛之谦',476,100,40,gold,song,9);
 center('12 / 25',799,100,46,gold,roman,4);
 line(68,131,892,131,'#ffde9766');
 const foil=p.createLinearGradient(0,200,0,359);
 ['#ffe2a5','#fffdeb','#ffedc6','#eab767'].forEach((v,i)=>foil.addColorStop(i/3,v));
 p.save();p.translate(286,278);p.rotate(-.075);
 p.shadowColor='#02163e';p.shadowBlur=12;p.shadowOffsetY=5;
 center('天外来物',0,43,129,foil,brush,-9);
 p.restore();
 line(79,402,133,402,gold);line(430,402,484,402,gold);
 center('圣诞限定场',282,417,42,paper,song,13);
 star(79,402,8);star(484,402,8);
 for(let row=0;row<3;row++){
   p.fillStyle=['#527eae','#264d7d',navy][row];
   for(let x=0;x<960;x+=4){
     const y=574+row*52+Math.sin(x*.012+row*2)*30+Math.sin(x*.028+row)*12+random()*7;
     p.fillRect(x,y,5,750-y);
     if(row===2 && random()<.46){
       const h=18+random()*55+Math.abs(x-480)*.13;
       for(let j=0;j<4;j++){
         const top=y-h+j*h*.19,w=h*(.09+.03*j);
         p.beginPath();p.moveTo(x,top);p.lineTo(x-w,top+h*.48);p.lineTo(x+w,top+h*.48);p.fill();
       }
     }
   }
 }
 p.fillStyle=navy;p.fillRect(0,738,960,316);
 label('2026',67,830,62,paper,roman);
 label('年',199,827,36,gold,song);
 label('12',252,830,62,paper,roman);
 label('月',323,827,36,gold,song);
 label('25',372,830,62,paper,roman);
 label('日',443,827,36,gold,song);
 star(520,810,10);center('圣诞节',623,826,41,paper,song,5);
 center('20:00',807,830,62,gold,roman,1);
 line(68,873,892,873,'#aacbde55');
 center('银河系 · 圣诞星球',246,953,39,ice,song,4);
 center('CHRISTMAS LIVE',730,951,31,gold,roman,4);
 p.fillStyle=paper;p.fillRect(0,1030,960,310);
 p.setLineDash([12,12]);line(34,1030,927,1030,'#ca974d',4);p.setLineDash([]);
 for(const x of [0,960]){
   p.save();p.globalCompositeOperation='destination-out';p.beginPath();p.arc(x,1030,32,0,7);p.fill();p.restore();
 }
 p.strokeStyle='#e1bb76';p.lineWidth=2;p.beginPath();p.roundRect(18,18,924,1304,31);p.stroke();
 const bronze='#825326';
 center('特邀观众',213,1114,32,bronze,song,8);
 center('秦梦婷',212,1207,87,navy,brush,5);
 line(383,1083,383,1215,'#c89c60');
 center('VIP  ·  座位',570,1114,32,bronze,song,5);
 label('01',443,1202,73,navy,roman);label('排',522,1200,36,bronze,song);
 label('01',591,1202,73,navy,roman);label('座',670,1200,36,bronze,song);
 for(let x=785;x<895;x+=9)p.fillRect(x,1090,2+random()*5,120);
 center('NO. 20261225-001',211,1281,28,navy,roman,3);center('非官方纪念票 · 仅供收藏',720,1281,27,navy,song,2);
 p.restore();
 $('#ticket a').href=c.toDataURL();ticket.showModal();
}
$('#pass').onclick=showTicket;
ticket.addEventListener('close',()=>{if(live)reveal(true)});
window.addEventListener('tree:ticket',showTicket);
$('#backToTree').onclick=()=>ticket.close();

