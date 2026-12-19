/**
 * MediaPipe 手势识别。
 *
 * 设计前提：这一整块都是「锦上添花」。没有摄像头、用户拒绝授权、CDN 连不上，
 * 都只会让手势失效，绝不能影响 3D 场景的渲染 —— 旧版本把 `await initMediaPipe()`
 * 放在 init() 里且没有兜底，模型下载一失败就永远停在 loading 界面。
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { CONFIG, STATE } from './config.js';
import { particleSystem } from './particle.js';
import { setStatus } from './ui.js';
let lastSeen=0, lastFire=-4000, thumbHeld=false, owned=null, lastRun=0;
const interval=matchMedia('(pointer:coarse)').matches?83:55;
window.addEventListener('tree:photos-changed',()=>photoQueue=[]);
window.addEventListener('pointerdown',()=>owned=null);
window.addEventListener('keydown',()=>owned=null);
document.addEventListener('visibilitychange',()=>{
    clearTimeout(timer);
    if(!document.hidden && stream) predictWebcam();
});
let timer;

let firstHandShown = false;
const learned=new Set();
let originX=null;
function mark(type){
    if(learned.has(type))return;
    learned.add(type);
    window.dispatchEvent(new CustomEvent('tree:gesture-first',{detail:type}));
}

// 手势防抖：连续稳定若干帧才切换，避免手一抖状态乱跳
let candidateMode = null;
let candidateCount = 0, candidateSince=0, lastCandidateAt=0;
let lastSwitchAt = 0;
const STABLE_FRAMES = 3;
const SWITCH_COOLDOWN = 460; // ms

// 捏合"不重复"：一轮内不重复同一张照片
let photoQueue = [];

function pickFocusedPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO').map((p) => p.mesh);
    if (!photos.length) return null;
    photoQueue = photoQueue.filter((m) => photos.includes(m));
    if (!photoQueue.length) {
        photoQueue = photos.slice();
        for (let i = photoQueue.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [photoQueue[i], photoQueue[j]] = [photoQueue[j], photoQueue[i]];
        }
    }
    return photoQueue.shift() || null;
}

function applyMode(mode) {
    if (mode === STATE.mode) return;
    if (mode==='CONCERT'||mode==='BLUEHEART') {
        owned=null;
        window.dispatchEvent(new CustomEvent('tree:concert',{detail:mode}));
        return;
    }

    if (mode === 'SCATTER') {
        // 模式切换由主循环播放音效
        STATE.focusTarget = null;

    } else if (mode === 'FOCUS') {
        const photo = pickFocusedPhoto();
        if (!photo) return; // 没照片就不进聚焦，避免变成"空爆炸"
        STATE.focusTarget = photo;

    } else if (mode === 'TREE') {
        STATE.focusTarget = null;

    }

    if(mode==='HEART')STATE.focusTarget=null;
    STATE.mode = owned = mode;
}

const WASM_PATH = './vendor/mediapipe/wasm';
const MODEL_PATH = './models/hand_landmarker.task';

const MODE_LABEL = {
    CONCERT:'剪刀手 · 演唱会', BLUEHEART:'比心 · 灯海', HEART:'比心 · 星光', TREE: '握拳 · 聚成树',
    SCATTER: '张开 · 星云',
    FOCUS: '捏合 · 看照片',
};

// 连续出错多少帧才提示用户（偶发单帧失败不值得打扰）
const ERROR_LIMIT = 30;

let handLandmarker = null;
let video = null;
let stream = null;
let lastVideoTime = -1;
let consecutiveErrors = 0;

/** @returns {Promise<boolean>} 手势是否成功启用 */
export async function initGestures() {
    video = document.getElementById('webcam');

    // 已经有摄像头流了，直接复用
    if (stream) return true;

    if (!handLandmarker) {
        try {
            const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
            let model={modelAssetPath:MODEL_PATH};
            if(window.unpack){
                const [loader,binary,buf]=await Promise.all([vision.wasmLoaderPath,vision.wasmBinaryPath,MODEL_PATH].map(window.unpack));
                vision.wasmLoaderPath=URL.createObjectURL(new Blob([loader],{type:'text/javascript'}));
                vision.wasmBinaryPath=URL.createObjectURL(new Blob([binary],{type:'application/wasm'}));
                model={modelAssetBuffer:buf};
            }
            handLandmarker = await HandLandmarker.createFromOptions(vision, {
                baseOptions: { ...model, delegate: 'GPU' },
                runningMode: 'VIDEO',
                numHands: 2,
            });
        } catch (err) {
            console.warn('[tree] 手势模型加载失败，仅鼠标模式可用', err);
            disableWebcamUI('手势模型加载失败 · 鼠标仍可操作');
            return false;
        }
    }

    if (!navigator.mediaDevices?.getUserMedia) {
        disableWebcamUI('此浏览器不支持摄像头 · 鼠标仍可操作');
        return false;
    }

    try {
        stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: { ideal: 'user' }, // 手机上优先用前置摄像头
                width: { ideal: 640 },
                height: { ideal: 480 },
                frameRate: { ideal: 30 },
            },
        });
        consecutiveErrors=0;video.srcObject = stream;
        video.addEventListener('loadeddata', predictWebcam, { once: true });
        setStatus('摄像头已开启，伸手试试');
        return true;
    } catch (err) {
        // 授权被拒 / 被占用 / 无设备：不隐藏预览框，方便用户点「重试」
        console.warn('[tree] 摄像头不可用', err);
        const denied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
        setStatus(denied ? '没有拿到摄像头权限' : '摄像头不可用');
        return false;
    }
}

function disableWebcamUI(message) {

    setStatus(message);
}

function predictWebcam() {
    // rAF 必须排在最前：一旦 detectForVideo 抛错（video 尚未就绪、GPU 上下文
    // 丢失、ROI 异常），循环就再也排不上队，手势会在余下的整个会话里静默失效。
    clearTimeout(timer);
    if(document.hidden)return;
    const now=performance.now();
    timer=setTimeout(predictWebcam,interval);
    if(now-lastRun<interval-2||video.readyState<2)return;
    lastRun=now;

    if (!handLandmarker || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    try {
        processGestures(handLandmarker.detectForVideo(video, performance.now()));
    } catch (err) {
        // 偶发一帧失败无所谓，下一帧再来；连续失败才值得提醒
        if (++consecutiveErrors === ERROR_LIMIT) {
            console.warn(`[tree] 手势识别连续 ${ERROR_LIMIT} 帧出错，已降级为鼠标操作`, err);
            clearTimeout(timer);
            window.dispatchEvent(new Event("tree:camera-failed"));
            stream?.getTracks().forEach(track=>track.stop());
            stream=null;video.srcObject=null;
            document.body.classList.remove('camera-on');
            STATE.hand.detected=false;
            setStatus('手势识别异常 · 可触控操作');
        }
        return;
    }

    consecutiveErrors = 0;
}

/**
 * 用「相对比例」而非绝对像素距离判定手势，
 * 这样手离摄像头远近不同也能稳定识别。
 */
function processGestures(result) {
    if(document.body.matches('.waiting,.filming,.dim-scene,:has(dialog[open])')) {
        candidateCount=0;candidateMode=null;return;
    }
    const lm=result.landmarks?.[0];
    const wrist=lm?.[0],middleMCP=lm?.[9];
    const handSize=lm?Math.hypot(middleMCP.x-wrist.x,middleMCP.y-wrist.y):0;
    const now=performance.now();
    if(handSize<.055){
        candidateMode=null;candidateCount=0;
        STATE.hand.x*=.68;
        if(now-lastSeen<300)return;
        STATE.hand.detected=false;thumbHeld=false;originX=null;
        document.body.classList.remove('hand-detected');
        setStatus('未检测到手');
        if(!STATE.stageActive&&owned===STATE.mode&&now-lastSeen>1900){STATE.mode='TREE';STATE.focusTarget=null;owned=null}
        return;
    }
    lastSeen=now;
    STATE.hand.detected = true;
    document.body.classList.add('hand-detected');

    // 第一次看到手：触发一次"看到你啦"的小仪式
    if (!firstHandShown) {
        firstHandShown = true;
        window.dispatchEvent(new Event('tree:hand-first'));
    }

    // 取负号做镜像：预览画面用 CSS scaleX(-1) 翻转过（照镜子的直觉），
    // 而 MediaPipe 给的是未翻转的原始坐标。不翻的话，用户看着预览里手往右移，
    // 树却往反方向转 —— 画面和操作对不上。
    const x=1-2*middleMCP.x;
    if(originX===null)STATE.hand.x=x;
    STATE.hand.x+=((Math.abs(x)<.09?0:x)-STATE.hand.x)*.32;
    if(STATE.mode==='FOCUS'||STATE.mode==='HEART')originX=null;
    else{
        originX??=STATE.hand.x;
        if(Math.abs(STATE.hand.x-originX)>.27 && Math.abs(STATE.hand.x)>.13)mark('rotate');
    }
    STATE.hand.y+=(2*middleMCP.y-1-STATE.hand.y)*.32;

    const tips = [lm[8], lm[12], lm[16], lm[20]];
    const avgTipDist =
        tips.reduce((sum, t) => sum + Math.hypot(t.x - wrist.x, t.y - wrist.y), 0) / tips.length;

    const extensionRatio = avgTipDist / handSize;
    const pinchRatio = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / handSize;

    const g = CONFIG.gestures;

    // 判定当前想要的状态（先判握拳：否则拇指贴近食指会误判成捏合）
    let desired = null;
    const thumb=extensionRatio<1.52 && lm[4].y<lm[3].y-.23*handSize &&
        tips.every(t=>lm[4].y<t.y-.42*handSize);
    const other=result.landmarks[1];
    const near=i=>Math.hypot(lm[i].x-other[i].x,lm[i].y-other[i].y)<.64*handSize;
    // Compare fingertip reach to the knuckle so mirrored hands work alike.
    const dist=(a,b=0)=>Math.hypot(lm[a].x-lm[b].x,lm[a].y-lm[b].y)/handSize;
    const straight=i=>dist(i)>dist(i-2)+.25;
    const curled=i=>dist(i)<dist(i-2)+.12;
    const peace=straight(8)&&straight(12)&&curled(16)&&curled(20)&&dist(8,12)>.34;
    const fingerHeart=curled(12)&&curled(16)&&curled(20)&&dist(4,8)<.42&&
        Math.min(dist(4),dist(8))>1.28&&dist(8)>dist(6)-.06&&
        Math.min(dist(4),dist(8))>Math.max(dist(12),dist(16),dist(20))+.24;
    if(peace) desired='CONCERT';
    else if(fingerHeart||(other&&near(8)&&near(4)&&lm[4].y-lm[8].y>.45*handSize)){
        desired='BLUEHEART';
    }
    else if(thumb) desired='FIRE';
    else if (extensionRatio < g.fistExtensionRatio) desired = 'TREE';
    else if (pinchRatio < g.pinchRatio) desired = 'FOCUS';
    else if (extensionRatio > g.openExtensionRatio) desired = 'SCATTER';

    // Once the show starts, releasing the V sign must not become another command.
    const inShow=STATE.stageActive;
    if(inShow){
        const releasing=now-STATE.stageStartedAt<1400;
        const firmFist=desired==='TREE'&&[8,12,16,20].every(curled)&&extensionRatio<1.32;
        if(releasing||(!firmFist&&!['BLUEHEART','CONCERT','FIRE'].includes(desired)))desired=null;
    }

    // 防抖：连续稳定 N 帧、且过了冷却时间，才真正切换
    if(!thumb)thumbHeld=false;
    const name=({TREE:'fist',SCATTER:'open',FOCUS:'pinch',BLUEHEART:'heart',CONCERT:'peace'})[desired];
    if (desired && (desired !== STATE.mode || !learned.has(name))) {
        if (desired === candidateMode && (!inShow||now-lastCandidateAt<350)) candidateCount += 1;
        else {
            candidateMode = desired;
            candidateSince=now;
            candidateCount = 1;
        }

        lastCandidateAt=now;
        const hold=inShow?(desired==='TREE'?850:450):0;
        if (candidateCount >= STABLE_FRAMES && now-candidateSince>=hold && now - lastSwitchAt > SWITCH_COOLDOWN) {
            if(desired==='FIRE'){
                if(!thumbHeld&&now-lastFire>2500){
                    window.dispatchEvent(new Event('tree:fire'));
                    thumbHeld=true;lastFire=now;mark('fire');
                }
             }else{
                applyMode(desired);
                if(STATE.mode===desired)mark(name);
            }
            lastSwitchAt = now;
            candidateMode = null;
            candidateCount = 0;
        }
    } else {
        candidateMode = null;
        candidateCount = 0;
    }

    setStatus(MODE_LABEL[STATE.mode] ?? STATE.mode);
}
