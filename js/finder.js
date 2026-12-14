// 松枝和挂饰只出现在取景器，原始镜头画面单独保存。
const $=id=>document.getElementById(id);
function sprig(x,y,angle,length){
    let svg='<g transform="translate('+x+' '+y+') rotate('+angle+')"><path d="M0 0H'+length+'" stroke="#90633b" stroke-width="2.6"/>';
    for(let i=0;i<length;i+=2.1){
        const f=i/length;
        for(const side of [1,-1]){
            const w=9+9*(1-f)+4*Math.sin(i*9+side);
            const h=side*w*(.35+.62*(1-f)+.12*Math.sin(i));
            const color=['#184234','#27614c','#3c876a','#8ab49a','#165744'][Math.floor(i*3)%5];
            svg+='<path d="M'+i+' 0q7 '+h*.7+' '+w+' '+h+'Q'+(i+5)+' '+h*.22+' '+i+' 0" fill="'+color+'" stroke="'+color+'" stroke-width=".65"/>';
        }
    }
    return svg+'</g>';
}
function corner(){
    return `<svg viewBox="-22 -24 166 163" aria-hidden="true" class="bough">
    <path d="M7 8H128M7 8V110" fill="none" stroke="#907245"/>
    <path d="M55 0V43M14 45V91M104 0V24" stroke="#ffd884"/>
    <g fill="url(#bauble)" stroke="#ffc577" stroke-width=".7"><circle cx="55" cy="54" r="13"/><circle cx="14" cy="100" r="9"/></g>
    <path d="M51 42v-5h8v5M11 92v-4h6v4" fill="#edbf61"/>
    <path d="M43 54q12 9 24 0M45 60q10 7 20 0" fill="none" stroke="#ffdb92"/>
    <path d="M104 20l3 10 10 2-9 4 1 10-6-7-9 5 5-10-7-7 10 2Z" fill="url(#gilt)" stroke="#ffe2aa"/>
    ${[sprig(1,1,-3,112),sprig(-1,1,89,72),sprig(1,0,21,62),sprig(-2,1,57,51),sprig(7,6,38,43)].join('')}
    <g fill="url(#bauble)"><circle cx="4" cy="15" r="7"/><circle cx="15" cy="8" r="8"/><circle cx="22" cy="21" r="6"/></g>
    <g fill="url(#gilt)"><circle cx="36" cy="4" r="5"/><circle cx="1" cy="39" r="5"/><circle cx="83" cy="-1" r="4"/></g>
    <path d="M18 23q26-36 30-19Q52 21 18 23Q-8 51-9 28Q-9 12 18 23L49 49 32 44 30 53 16 25 8 66 4 54-6 58Z" fill="url(#velvet)" stroke="#efb273" stroke-width=".9"/>
    <circle cx="17" cy="23" r="6" fill="url(#gilt)"/>
    </svg>`;
}
export function decorate(){
    const frame=document.querySelector('.vf-frame');
    if(frame.querySelector('.bough'))return;
    frame.insertAdjacentHTML('beforeend',`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <radialGradient id="bauble" cx=".32" cy=".23" r=".8"><stop stop-color="#fff5ce"/><stop offset=".2" stop-color="#ff6354"/><stop offset=".57" stop-color="#bf1326"/><stop offset="1" stop-color="#57091c"/></radialGradient>
    <linearGradient id="gilt" x2=".8" y2="1"><stop stop-color="#bf7326"/><stop offset=".42" stop-color="#fff6b5"/><stop offset="1" stop-color="#e09538"/></linearGradient>
    <linearGradient id="velvet" x2=".9" y2=".45"><stop stop-color="#7c0924"/><stop offset=".47" stop-color="#eb3e39"/><stop offset=".68" stop-color="#870820"/><stop offset="1" stop-color="#d93031"/></linearGradient>
    </defs></svg>`+corner()+corner());
    const lights=document.createElement('div');lights.className='fairylights';
    for(let edge=0;edge<4;edge++){
        const horizontal=edge%2===0, count=horizontal?17:13;
        for(let n=0;n<count;n++){
            const bulb=document.createElement('i'),pos=(n+.5)*100/count+'%';
            bulb.style[horizontal?'left':'top']=pos;
            bulb.style[['top','right','bottom','left'][edge]]='0';
            bulb.style.setProperty('--delay',-((edge<2?n:count-n)+edge*2)*.09+'s');
            lights.append(bulb);
        }
    }
    frame.append(lights);
}
export function tick(n){
    const panel=$('viewfinder'),counter=$('countdown');
    const video=$('webcam');
    panel.style.setProperty('--ratio',(video.videoWidth||640)/(video.videoHeight||480));
    panel.dataset.beat=n;counter.textContent=n;
    if(!matchMedia('(prefers-reduced-motion:reduce)').matches){
        counter.animate([{transform:'scale(.7)',opacity:.5},{transform:'scale(1.1)',offset:.28},{transform:'scale(1)',opacity:1}],{duration:470});
        panel.querySelector('.vf-frame').animate([{boxShadow:'0 0 50px #ffc05388'},{boxShadow:'0 0 24px #f3a84333'}],{duration:950});
    }
}
