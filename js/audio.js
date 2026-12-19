// 内置薛之谦《认真的雪》，音频解码不可用时回退到合成和弦。
let carol, fallback=false;
function playDefault(){
    if(!ctx||song||fallback||!carol.paused)return;
    carol.play().catch(err=>{
        if(err.name==='NotSupportedError'&&!fallback){
            fallback=true;
            document.querySelector('#song-name').textContent='轻柔和弦';
            startPad();
        }
    });
}

import {store} from './store.js';
export function duck(quiet){if(master)fade(master.gain,soundOn?MASTER_VOLUME*(quiet?.29:1):0,.8)}
let ctx = null, synth, song, trackGain, revision=0;
let master = null, meter, spectrum;
export function musicLevel(){
    if(!meter||!soundOn)return 0;
    meter.getByteFrequencyData(spectrum);
    let sum=0;
    for(let i=1;i<=12;i++)sum+=spectrum[i];
    return sum/3060;
}
let started = false;
let soundOn = true;

let MASTER_VOLUME=.16;
try{
    soundOn=localStorage.getItem('tree.sound')!=='off';
    MASTER_VOLUME=Number(localStorage.getItem('tree.volume')??50)*.0032;
}catch{}
function saveSound(){
    try{localStorage.setItem('tree.sound',soundOn?'on':'off');localStorage.setItem('tree.volume',Math.round(MASTER_VOLUME/.0032))}catch{}
}
export function initSound(btn){
    btn.textContent=soundOn?'声音开':'声音关';
    const slider=document.querySelector('#volume');
    slider.value=MASTER_VOLUME/.0032;
    slider.oninput=()=>{
        startAudio(); MASTER_VOLUME=slider.value*.0032;
        if(master)fade(master.gain,soundOn?MASTER_VOLUME:0,.12);
        saveSound();
    };
    document.querySelector('#music').onchange=e=>{
        const file=e.target.files[0];e.target.value='';
        if(file){revision++;startAudio();setSong(file,true)}
    };
    document.querySelector('#reset-song').onclick=()=>{revision++;setSong(null,true)};
    store('get','music').then(r=>{if(r&&!revision)setSong(r.file,false)});
}
function setSong(file,save){
    if(song){
        const old=song;
        if(trackGain)fade(trackGain.gain,0,.55);
        setTimeout(()=>{old.pause();URL.revokeObjectURL(old.src)},650);
    }
    trackGain=null;song=null;
    document.querySelector('#song-name').textContent=file?file.name:(fallback?'轻柔和弦':'认真的雪 · 薛之谦');
    if(file){
        const audio=song=new Audio(URL.createObjectURL(file));audio.loop=true;
        audio.onerror=()=>{if(song===audio){setSong(null,true);alert('无法播放此音乐，已恢复默认配乐')}};
        if(save)audio.oncanplay=()=>{if(song===audio){audio.oncanplay=null;store('put',{file},'music')}};
    }else if(save)store('delete','music');
    if(ctx)mixSong();
}
function mixSong(){
    fade(synth.gain,song?0:1,.7);
    if(!song){playDefault();return}
    setTimeout(()=>{if(song)carol.pause()},800);
    if(!trackGain){
        trackGain=ctx.createGain();trackGain.gain.value=0;
        ctx.createMediaElementSource(song).connect(trackGain).connect(master);
        fade(trackGain.gain,1,1);
    }
    const active=song;
    song.play().catch(()=>{if(active===song)fade(synth.gain,1,.5)});
}
export function playGather(){
    if(ctx)[784,659,523,392].forEach((n,i)=>blip(n,i*.105,1.3,.055));
}

export function startAudio() {
    if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;

        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0;
        master.connect(ctx.destination);
        meter=ctx.createAnalyser();meter.fftSize=512;meter.smoothingTimeConstant=.73;
        spectrum=new Uint8Array(meter.frequencyBinCount);master.connect(meter);
        synth=ctx.createGain();synth.connect(master);

        carol=document.getElementById('carol');
        const quiet=ctx.createGain();quiet.gain.value=.69;
        ctx.createMediaElementSource(carol).connect(quiet).connect(synth);
    }

    if (ctx.state === 'suspended') ctx.resume();
    if(!started||song?.paused||(!song&&carol.paused))mixSong();
    started = true;
    fade(master.gain, soundOn ? MASTER_VOLUME : 0, 1.6);
}

export function toggleSound() {
    soundOn = !soundOn;saveSound();
    if (master) fade(master.gain, soundOn ? MASTER_VOLUME : 0, 0.5);
    return soundOn;
}

export function isSoundOn() {
    return soundOn;
}

function fade(param, to, time) {
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(to, now + time);
}

/** 不断变化的柔和和弦铺底。 */
function startPad() {
    const chords = [
        [130.81, 196.0, 261.63, 329.63], // C
        [110.0, 164.81, 261.63, 329.63], // Am
        [87.31, 174.61, 220.0, 293.66], // F
        [98.0, 196.0, 246.94, 293.66], // G
    ];
    let idx = 0;

    const playChord = () => {
        if (!ctx) return;
        const chord = chords[idx % chords.length];
        idx++;
        const t = ctx.currentTime;
        const dur = 4.4;

        chord.forEach((freq, k) => {
            const osc = ctx.createOscillator();
            osc.type = k === 0 ? 'sine' : 'triangle';
            osc.frequency.value = freq;

            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0, t);
            gain.gain.linearRampToValueAtTime(0.05 / (k + 1), t + 1.3);
            gain.gain.linearRampToValueAtTime(0, t + dur);

            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 1100;

            osc.connect(gain);
            gain.connect(lp);
            lp.connect(synth);
            osc.start(t);
            osc.stop(t + dur + 0.1);
        });
    };

    playChord();
    setInterval(playChord, 4200);
}

/* ---------- 关键时刻音效 ---------- */

function blip(freq, when, dur, vol) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime + when;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
}

/** 拆信 / 识别到手时的一声轻铃。 */
export function playChime() {
    if (!ctx || !started) return;
    blip(1046.5, 0, 1.4, 0.09);
    blip(1568.0, 0.08, 1.2, 0.05);
}

/** 炸成星云时的一串上扬音。 */
export function playScatter() {
    if (!ctx || !started) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => blip(f, i * 0.05, 0.7, 0.05));
}

/** 普通点击的一次轻响。 */
export function playPop() {
    if (!ctx || !started) return;
    blip(880, 0, 0.18, 0.05);
}

/** 拍照快门「咔哒」。 */
export function playShutter() {
    if (!ctx || !started) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.07);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.07, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + 0.13);
}
