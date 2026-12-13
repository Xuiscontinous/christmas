/**
 * 背景音乐：用 Web Audio 现场合成一段很轻的极光氛围乐（无需任何音频文件）。
 * 这样既不依赖外部资源、也不会有版权问题，纯原创。
 *
 * 浏览器策略：必须在「用户手势」里才能出声，所以首次点击/触摸时才真正 start。
 */

let ctx = null;
let master = null;
let started = false;
let soundOn = true;

const MASTER_VOLUME = 0.16;

export function startAudio() {
    if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;

        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0;
        master.connect(ctx.destination);

        // 简易「混响」：一个带反馈的延迟，让 bells 有空间感
        const delay = ctx.createDelay(0.8);
        delay.delayTime.value = 0.34;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.33;
        const wet = ctx.createGain();
        wet.gain.value = 0.28;
        delay.connect(feedback);
        feedback.connect(delay);
        delay.connect(wet);
        wet.connect(master);

        startPad();
        startBells(delay);
    }

    if (ctx.state === 'suspended') ctx.resume();
    started = true;
    fade(master.gain, soundOn ? MASTER_VOLUME : 0, 1.6);
}

export function toggleSound() {
    soundOn = !soundOn;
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
            lp.connect(master);
            osc.start(t);
            osc.stop(t + dur + 0.1);
        });
    };

    playChord();
    setInterval(playChord, 4200);
}

/** 偶尔叮一声的钟琴，点缀旋律。 */
function startBells(fx) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

    const ring = () => {
        const freq = scale[Math.floor(Math.random() * scale.length)];
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.06, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);

        osc.connect(gain);
        gain.connect(master);
        gain.connect(fx);
        osc.start(t);
        osc.stop(t + 2.0);
    };

    setInterval(() => {
        if (soundOn && started && Math.random() < 0.72) ring();
    }, 1500);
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
