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
import { setStatus, setDebug } from './ui.js';
import { playScatter } from './audio.js';

let firstHandShown = false;
const firstGesture = { fist: false, open: false, pinch: false };

// 手势防抖：连续稳定若干帧才切换，避免手一抖状态乱跳
let candidateMode = null;
let candidateCount = 0;
let lastSwitchAt = 0;
const STABLE_FRAMES = 3;
const SWITCH_COOLDOWN = 220; // ms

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

    if (mode === 'SCATTER') {
        playScatter();
        STATE.focusTarget = null;
        if (!firstGesture.open) {
            firstGesture.open = true;
            window.dispatchEvent(new CustomEvent('tree:gesture-first', { detail: 'open' }));
        }
    } else if (mode === 'FOCUS') {
        const photo = pickFocusedPhoto();
        if (!photo) return; // 没照片就不进聚焦，避免变成"空爆炸"
        STATE.focusTarget = photo;
        if (!firstGesture.pinch) {
            firstGesture.pinch = true;
            window.dispatchEvent(new CustomEvent('tree:gesture-first', { detail: 'pinch' }));
        }
    } else if (mode === 'TREE') {
        STATE.focusTarget = null;
        if (!firstGesture.fist) {
            firstGesture.fist = true;
            window.dispatchEvent(new CustomEvent('tree:gesture-first', { detail: 'fist' }));
        }
    }

    STATE.mode = mode;
}

const WASM_PATH = './vendor/mediapipe/wasm';
const MODEL_PATH = './models/hand_landmarker.task';

const MODE_LABEL = {
    TREE: '握拳 · 聚成树',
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
            handLandmarker = await HandLandmarker.createFromOptions(vision, {
                baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
                runningMode: 'VIDEO',
                numHands: 1,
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
        video.srcObject = stream;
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
    const wrapper = document.getElementById('webcam-wrapper');
    if (wrapper) wrapper.style.display = 'none';
    setStatus(message);
}

function predictWebcam() {
    // rAF 必须排在最前：一旦 detectForVideo 抛错（video 尚未就绪、GPU 上下文
    // 丢失、ROI 异常），循环就再也排不上队，手势会在余下的整个会话里静默失效。
    requestAnimationFrame(predictWebcam);

    if (!handLandmarker || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    try {
        processGestures(handLandmarker.detectForVideo(video, performance.now()));
    } catch (err) {
        // 偶发一帧失败无所谓，下一帧再来；连续失败才值得提醒
        if (++consecutiveErrors === ERROR_LIMIT) {
            console.warn(`[tree] 手势识别连续 ${ERROR_LIMIT} 帧出错，已降级为鼠标操作`, err);
            setStatus('手势识别异常 · 鼠标仍可操作');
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
    if (!result.landmarks?.length) {
        STATE.hand.detected = false;
        document.body.classList.remove('hand-detected');
        setStatus('未检测到手');
        setDebug('—');
        return;
    }

    const lm = result.landmarks[0];
    const wrist = lm[0];
    const middleMCP = lm[9];   // 中指指根

    // 以「手腕→中指指根」为基准长度，抵消远近带来的尺度差异。
    // 这道门槛必须在写 STATE.hand 之前：手太小说明人离得很远或识别不稳，
    // 此时的坐标抖得厉害，一旦写进去就会直接甩动 SCATTER 模式下的视角。
    const handSize = Math.hypot(middleMCP.x - wrist.x, middleMCP.y - wrist.y);
    if (handSize < CONFIG.gestures.minHandSize) {
        STATE.hand.detected = false;
        document.body.classList.remove('hand-detected');
        return;
    }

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
    STATE.hand.x = -(middleMCP.x - 0.5) * 2;
    STATE.hand.y = (middleMCP.y - 0.5) * 2;

    const tips = [lm[8], lm[12], lm[16], lm[20]];
    const avgTipDist =
        tips.reduce((sum, t) => sum + Math.hypot(t.x - wrist.x, t.y - wrist.y), 0) / tips.length;

    const extensionRatio = avgTipDist / handSize;
    const pinchRatio = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / handSize;

    setDebug(
        `size ${handSize.toFixed(3)} · ext ${extensionRatio.toFixed(2)} · pinch ${pinchRatio.toFixed(2)}`
    );

    const g = CONFIG.gestures;

    // 判定当前想要的状态（先判握拳：否则拇指贴近食指会误判成捏合）
    let desired = null;
    if (extensionRatio < g.fistExtensionRatio) desired = 'TREE';
    else if (pinchRatio < g.pinchRatio) desired = 'FOCUS';
    else if (extensionRatio > g.openExtensionRatio) desired = 'SCATTER';

    // 防抖：连续稳定 N 帧、且过了冷却时间，才真正切换
    if (desired && desired !== STATE.mode) {
        if (desired === candidateMode) candidateCount += 1;
        else {
            candidateMode = desired;
            candidateCount = 1;
        }

        const now = performance.now();
        if (candidateCount >= STABLE_FRAMES && now - lastSwitchAt > SWITCH_COOLDOWN) {
            applyMode(desired);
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
