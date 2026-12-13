/**
 * 界面：加载遮罩、上传按钮、首次引导、保存图片、快捷键、状态条。
 */
import { STATE } from './config.js';
import { handleImageUpload } from './photos.js';
import { saveImage } from './capture.js';
import { isDemoMode } from './demo.js';
import { startAudio, toggleSound } from './audio.js';

const SEEN_KEY = 'grand-luxury-tree:onboarded';

let statusEl = null;
let debugEl = null;
let onboardingEl = null;
let letterEl = null;
let startGateEl = null;
let wechatTipEl = null;

export function initUI() {
    statusEl = document.getElementById('status-info');
    debugEl = document.getElementById('debug-info');
    onboardingEl = document.getElementById('onboarding');
    letterEl = document.getElementById('letter');
    startGateEl = document.getElementById('start-gate');
    wechatTipEl = document.getElementById('wechat-tip');

    document.getElementById('file-input').addEventListener('change', handleImageUpload);
    document.getElementById('folder-input').addEventListener('change', handleImageUpload);
    document.getElementById('save-btn').addEventListener('click', onSave);
    document.getElementById('help-btn').addEventListener('click', () => toggleOnboarding(true));
    document.getElementById('onboarding-close').addEventListener('click', () => {
        toggleOnboarding(false);
        startAudio();
    });

    document.getElementById('letter-btn').addEventListener('click', () => toggleLetter(true));
    document.getElementById('letter-close').addEventListener('click', () => toggleLetter(false));
    document.getElementById('letter-ok').addEventListener('click', () => toggleLetter(false));

    const soundBtn = document.getElementById('sound-btn');
    soundBtn.addEventListener('click', () => {
        startAudio();
        soundBtn.textContent = toggleSound() ? '声音开' : '声音关';
    });

    // 摄像头授权 / 微信提示
    document.getElementById('wechat-continue').addEventListener('click', () => {
        if (wechatTipEl) wechatTipEl.hidden = true;
        showStartGate();
    });
    document.getElementById('cam-start').addEventListener('click', () => {
        if (startGateEl) startGateEl.hidden = true;
        startAudio();
        window.dispatchEvent(new Event('tree:request-gestures'));
    });
    document.getElementById('cam-skip').addEventListener('click', () => {
        if (startGateEl) startGateEl.hidden = true;
        const w = document.getElementById('webcam-wrapper');
        if (w) w.style.display = 'none';
        setStatus('未开启摄像头 · 拖动旋转、滚轮缩放，T / S 切换形态');
    });
    window.addEventListener('tree:camera-failed', () => {
        showStartGate('没拿到摄像头权限。点一下浏览器地址栏的锁形图标，把「摄像头」设为允许，再点重试。');
    });

    // 浏览器要求音乐必须由用户手势触发：任何第一次点击/触摸都启动一次
    window.addEventListener('pointerdown', () => startAudio(), { once: true });

    window.addEventListener('keydown', onKeyDown);

    const params = new URLSearchParams(location.search);
    const skipGate = isDemoMode() || params.has('mode') || params.has('nointro');
    if (!skipGate) maybeShowGate();

    // 调试/分享用：?letter=1 直接展开信
    if (params.has('letter')) toggleLetter(true);
}

/* ---------- 摄像头授权引导 ---------- */

function isWeChat() {
    return /MicroMessenger/i.test(navigator.userAgent);
}

async function maybeShowGate() {
    if (isWeChat()) {
        if (wechatTipEl) wechatTipEl.hidden = false;
        return;
    }
    // 之前已经授权过就直接开，不再打扰
    let granted = false;
    try {
        const status = await navigator.permissions.query({ name: 'camera' });
        granted = status.state === 'granted';
    } catch {
        granted = false;
    }
    if (granted) {
        window.dispatchEvent(new Event('tree:request-gestures'));
        return;
    }
    showStartGate();
}

function showStartGate(errorMsg) {
    if (!startGateEl) return;
    const msg = document.getElementById('cam-msg');
    const btn = document.getElementById('cam-start');
    if (errorMsg) {
        if (msg) msg.textContent = errorMsg;
        if (btn) btn.textContent = '重试开启摄像头';
    } else {
        if (msg) msg.textContent = '摄像头只用来识别手势，画面只在你手机本地处理，不会上传。';
        if (btn) btn.textContent = '开启摄像头，点亮它';
    }
    startGateEl.hidden = false;
}

/* ---------- 拆信 ---------- */

function toggleLetter(show) {
    if (!letterEl) return;
    letterEl.hidden = !show;
    if (show) startAudio();
}

/* ---------- 首次引导 ---------- */

function hasSeenOnboarding() {
    // 隐私模式下 localStorage 会直接抛异常，读不到就当没看过，无伤大雅
    try {
        return localStorage.getItem(SEEN_KEY) === '1';
    } catch {
        return false;
    }
}

function toggleOnboarding(show) {
    if (!onboardingEl) return;
    onboardingEl.hidden = !show;

    if (show) return;
    try {
        localStorage.setItem(SEEN_KEY, '1');
    } catch {
        // 存不下就算了，下次再弹一遍也不是什么大问题
    }
}

/* ---------- 保存图片 ---------- */

async function onSave(e) {
    const btn = e.currentTarget;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '保存中…';

    try {
        const ok = await saveImage();
        btn.textContent = ok ? '已保存' : '保存失败';
    } catch (err) {
        console.error('[tree] 保存图片失败', err);
        btn.textContent = '保存失败';
    }

    setTimeout(() => {
        btn.textContent = label;
        btn.disabled = false;
    }, 1600);
}

/* ---------- 快捷键 ---------- */

function onKeyDown(e) {
    // 只在「真的能打字」的输入框里才忽略快捷键；
    // 文件选择框（type=file）获得焦点时，按键应照常生效，
    // 否则点过「选照片」后再按 H/T/S 就像失灵了一样。
    const el = e.target;
    const tag = el && el.tagName;
    const type = ((el && el.type) || '').toLowerCase();
    const typing = tag === 'TEXTAREA' ||
        (tag === 'INPUT' && ['text', 'search', 'email', 'password', 'tel', 'url', 'number'].includes(type));
    if (typing) return;
    // 放过一切组合键：Cmd/Ctrl+S 是「保存网页」，不该把树炸开；
    // Cmd+H 是 macOS 的隐藏窗口，Ctrl+D 是加书签，都不该被我们截胡。
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // 演示模式接管了形态切换，按键掺和进来只会打架
    if (isDemoMode()) return;

    // 中文输入法组词的时候不要抢按键
    if (e.isComposing) return;

    if (e.key === 'Escape' || e.code === 'Escape') {
        toggleOnboarding(false);
        toggleLetter(false);
        return;
    }

    // 用「物理键位」e.code 来判断：中文输入法开着时 e.key 可能不是字母，
    // 甚至根本收不到，用 e.code（KeyH/KeyT/KeyS）才稳。
    const key = (e.key || '').toLowerCase();
    if (e.code === 'KeyH' || key === 'h') {
        document.body.classList.toggle('ui-hidden-all');
    } else if (e.code === 'KeyD' || key === 'd') {
        document.body.classList.toggle('debug-visible');
    } else if (e.code === 'KeyT' || key === 't') {
        STATE.mode = 'TREE';
        STATE.focusTarget = null;
    } else if (e.code === 'KeyS' || key === 's') {
        STATE.mode = 'SCATTER';
        STATE.focusTarget = null;
    }
}

/* ---------- 状态显示 ---------- */

/** 面向用户的一行提示。 */
export function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
}

/** 手势原始数值，只有按过 D 才可见。 */
export function setDebug(text) {
    if (debugEl) debugEl.textContent = text;
}

export function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    loader.style.opacity = '0';
    setTimeout(() => loader.remove(), 800);
}
