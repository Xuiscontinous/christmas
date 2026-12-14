import {decorate,tick} from './finder.js';
/**
 * 界面：加载遮罩、上传按钮、首次引导、保存图片、快捷键、状态条。
 */
import { STATE } from './config.js';
import {startFilm,fireworks,dissolve,message} from './magic.js';
import {duck} from './audio.js';
import { favorite, annotate, restore, handleImageUpload, addCanvasPhoto, captureWebcamFrame, getPhotoItems, removePhoto } from './photos.js';
import { saveCard } from './capture.js';
import { isDemoMode } from './demo.js';
import { initSound, startAudio, toggleSound, playChime, playPop, playShutter } from './audio.js';
import { setSnowDensity } from './snow.js';

const SEEN_KEY = 'grand-luxury-tree:onboarded';

let statusEl = null;
let debugEl = null;
let onboardingEl = null;
let letterEl = null;
let startGateEl = null;
let wechatTipEl = null;
let coachEl = null;
let toastEl = null;
let settingsEl = null;

export function initUI() {
    statusEl = document.getElementById('status-info');
    debugEl = document.getElementById('debug-info');
    onboardingEl = document.getElementById('onboarding');
    letterEl = document.getElementById('letter');
    startGateEl = document.getElementById('start-gate');
    wechatTipEl = document.getElementById('wechat-tip');
    coachEl = document.getElementById('gesture-coach');
    toastEl = document.getElementById('toast');
    settingsEl = document.getElementById('settings');

    document.getElementById('file-input').addEventListener('change', handleImageUpload);
    document.getElementById('folder-input').addEventListener('change', handleImageUpload);
    const tabs=[...onboardingEl.querySelectorAll('.chapters button')];
    const pages=[...onboardingEl.querySelectorAll('.reading section')];
    const reader=onboardingEl.querySelector('.reading');
    const prev=document.getElementById('guide-prev'),next=document.getElementById('guide-next');
    const more=document.createElement('button');
    more.className='guide-more';more.textContent='向下看 ↓';more.hidden=true;
    reader.after(more);
    const checkMore=()=>more.hidden=reader.scrollTop+reader.clientHeight>=reader.scrollHeight-6;
    more.onclick=()=>reader.scrollBy({top:reader.clientHeight*.76,behavior:'smooth'});
    reader.addEventListener('scroll',checkMore);
    new ResizeObserver(checkMore).observe(reader);
    let chapter=0;
    function showChapter(index){
        chapter=index;
        tabs.forEach((tab,i)=>{
            tab.setAttribute('aria-pressed',String(i===index));
            pages[i].hidden=i!==index;
        });
        reader.scrollTop=0;requestAnimationFrame(checkMore);
        prev.disabled=index===0;
        next.textContent=index===pages.length-1?'回首页':'下一页';
        pages[index].animate([{opacity:.3,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:200});
    }
    tabs.forEach((tab,i)=>tab.onclick=()=>showChapter(i));
    prev.onclick=()=>showChapter(Math.max(0,chapter-1));
    next.onclick=()=>showChapter((chapter+1)%pages.length);
    showChapter(0);
    document.getElementById('help-link').addEventListener('click', () => {
        if (settingsEl) settingsEl.hidden = true;
        updateDim();
        toggleOnboarding(true);
    });
    document.getElementById('onboarding-close').addEventListener('click', () => {
        toggleOnboarding(false);
        startAudio();
    });

    document.getElementById('letter-btn').addEventListener('click', () => toggleLetter(true));
    document.getElementById('letter-close').addEventListener('click', () => toggleLetter(false));
    document.getElementById('letter-ok').onclick=()=>toggleLetter(false,true);
    document.getElementById('seal').onclick=()=>{
        letterEl.classList.add('opened');playChime();
    };
    letterEl.querySelector('.letter-card').onclick=()=>letterEl.classList.add('read');
    letterEl.onclick=e=>{if(e.target===letterEl)toggleLetter(false)};

    const soundBtn = document.getElementById('sound-btn');
    window.addEventListener('tree:storage-error',()=>showToast('浏览器存储不可用，修改可能无法保存'));
    initSound(soundBtn);
    soundBtn.addEventListener('click', () => {
        startAudio();
        soundBtn.textContent = toggleSound() ? '声音开' : '声音关';
    });

    document.getElementById('card-btn').addEventListener('click', onCard);

    // 回忆相册（右侧抽屉）+ 拍照挂树
    const galleryEl = document.getElementById('gallery');
    document.querySelector('.dock').addEventListener('click',e=>{
        const button=e.target.closest('.dock-btn');
        if(!button)return;
        document.getElementById('end-prompt').hidden=true;
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
            button.querySelector('svg').animate([{transform:'scale(.84)'},{transform:'translateY(-3px) scale(1.12)'},{transform:'none'}],{duration:360});
    });
    const setGallery = (open) => {
        if (!galleryEl) return;
        galleryEl.classList.toggle('open', open);
        const undo=document.getElementById('undo');
        if(open)galleryEl.querySelector('.gallery-foot').before(undo);
        else document.body.append(undo);
        galleryEl.setAttribute('aria-hidden', open ? 'false' : 'true');
        updateDim();
    };
    document.getElementById('gallery-btn').addEventListener('click', () => setGallery(true));
    document.getElementById('gallery-close').addEventListener('click', () => setGallery(false));
    // 点相册以外的地方也能收起
    document.addEventListener('pointerdown', (e) => {
        if (!galleryEl || !galleryEl.classList.contains('open')) return;
        const t = e.target;
        if (t && t.closest && (galleryEl.contains(t) || t.closest('#gallery-btn, #annotation, #undo'))) return;
        setGallery(false);
    });
    document.getElementById('gallery-snap').addEventListener('click', onSnap);
    document.getElementById('snap-btn').addEventListener('click', onSnap);
    window.addEventListener('tree:photos-changed', buildGallery);
    buildGallery();

    const settingsBtn = document.getElementById('settings-btn');
    if (settingsBtn) settingsBtn.addEventListener('click', () => {
        if (settingsEl) { settingsEl.hidden = false; updateDim(); }
    });
    const settingsClose = document.getElementById('settings-close');
    if (settingsClose) settingsClose.addEventListener('click', () => {
        if (settingsEl) { settingsEl.hidden = true; updateDim(); }
    });

    // 画质切换（重新载入页面）
    document.querySelectorAll('.chips[data-group="quality"] .chip').forEach((chip) => {
        chip.classList.toggle('active',chip.dataset.q===(new URLSearchParams(location.search).get('quality')||'auto'));
        chip.addEventListener('click', () => {
            const u = new URL(location.href);
            u.searchParams.set('quality', chip.dataset.q);
            location.href = u.href;
        });
    });
    // 雪量
    document.querySelectorAll('.chips[data-group="snow"] .chip').forEach((chip) => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('.chips[data-group="snow"] .chip').forEach((c) => c.classList.remove('active'));
            chip.classList.add('active');
            setSnowDensity(chip.dataset.snow);
        });
    });

    // 手势教练 + 首次识别到手的仪式
    window.addEventListener('tree:hand-first', () => {
        showCoach();
        showToast('看到你啦 ✧');
        playChime();
        window.dispatchEvent(new Event('tree:celebrate'));
        window.dispatchEvent(new Event('tree:start-reveal'));
    });
    window.addEventListener('tree:gesture-first', (e) => markGesture(e.detail));

    // 摄像头授权 / 微信提示
    document.getElementById('wechat-continue').addEventListener('click', () => {
        if (wechatTipEl) wechatTipEl.hidden = true;
        showGiftIntro();
    });
    const giftOpen = document.getElementById('gift-open');
    document.querySelector('.gift-picture').onclick=()=>giftOpen.click();
    if (giftOpen) giftOpen.addEventListener('click', () => {
        const gi = document.getElementById('gift-intro');
        if (gi) gi.hidden = true;
        startAudio();
        startFilm();
    });
    document.getElementById('cam-start').addEventListener('click', () => {
        if (startGateEl) startGateEl.hidden = true;
        startAudio();
        showCoach();
        window.dispatchEvent(new Event('tree:request-gestures'));
    });
    document.getElementById('cam-skip').addEventListener('click', () => {
        if (startGateEl) startGateEl.hidden = true;
        hideCoach();
        setStatus('点击开启手势');
        window.dispatchEvent(new Event('tree:start-reveal'));
    });
    window.addEventListener('tree:camera-failed', () => {
        hideCoach();
        window.dispatchEvent(new Event('tree:start-reveal'));
        showStartGate('手势暂不可用。请检查摄像头授权及浏览器支持，或跳过后双击切换形态。');
    });

    // 拆信后的收尾：带走一张卡片
    const endCard = document.getElementById('end-card-btn');
    if (endCard) endCard.addEventListener('click', (e) => {
        const p = document.getElementById('end-prompt');
        if (p) p.hidden = true;
        onCard(e);
    });
    const endClose = document.getElementById('end-close-btn');
    if (endClose) endClose.addEventListener('click', () => {
        const p = document.getElementById('end-prompt');
        if (p) p.hidden = true;
    });

    const cvClose = document.getElementById('card-view-close');
    if (cvClose) cvClose.addEventListener('click', () => {
        const v = document.getElementById('card-view');
        if (v) v.hidden = true;
        if (window.__cardUrl) {
            try { URL.revokeObjectURL(window.__cardUrl); } catch { /* 忽略 */ }
            window.__cardUrl = null;
        }
        const img = document.getElementById('card-img');
        if (img) img.removeAttribute('src');
    });

    // 浏览器要求音乐必须由用户手势触发：任何第一次点击/触摸都启动一次
    window.addEventListener('pointerdown', () => startAudio(), { once: true });

    window.addEventListener('keydown', onKeyDown);

    const params = new URLSearchParams(location.search);
    const skipGate = isDemoMode() || params.has('mode') || params.has('nointro');
    const preview = document.getElementById('webcam-wrapper');
    preview.addEventListener('click',()=>{
        if(!document.body.classList.contains('camera-on') && document.getElementById('gift-intro').hidden) showStartGate();
    });
    setStatus('点击开启手势');
    if (params.has('help')) toggleOnboarding(true);
    else if (!skipGate) maybeShowGate();

    // 调试/分享用：?letter=1 直接展开信；?settings=1 直接打开设置；?gallery=1 直接打开相册
    if (params.has('letter')) toggleLetter(true);
    if (params.has('settings') && settingsEl) settingsEl.hidden = false;
    if (params.has('gallery')) setGallery(true);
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
    showGiftIntro();
}

function showGiftIntro() {
    const gi = document.getElementById('gift-intro');
    if (gi) gi.hidden = false;
    updateDim();
}

/** 只要有面板/抽屉/信件打开，就把背景树轻微虚化变暗，形成"专注态"。 */
function updateDim() {
    const g = document.getElementById('gallery');
    const l = document.getElementById('letter');
    const s = document.getElementById('settings');
    const dim = Boolean((g && g.classList.contains('open')) || (l && !l.hidden) || (s && !s.hidden));
    document.body.classList.toggle('dim-scene', dim);
}

let endPromptTimer = 0;
function showEndPrompt() {
    const el = document.getElementById('end-prompt');
    if (!el) return;
    el.hidden = false;
    clearTimeout(endPromptTimer);
    endPromptTimer = setTimeout(() => { el.hidden = true; }, 9000);
}

function showStartGate(errorMsg) {
    if (!startGateEl) return;
    const msg = document.getElementById('cam-msg');
    msg.hidden=!errorMsg;
    const btn = document.getElementById('cam-start');
    if (errorMsg) {
        if (msg) msg.textContent = errorMsg;
        if (btn) btn.textContent = '重试开启摄像头';
    } else {
        msg.textContent = '';
        if (btn) btn.textContent = '开启摄像头，点亮它';
    }
    startGateEl.hidden = false;
}

/* ---------- 拆信 ---------- */

function toggleLetter(show,complete=false) {
    const wasOpen=!letterEl.hidden;
    if(show){
        letterEl.classList.remove('read','opened','leaving');
        letterEl.hidden=false;startAudio();duck(true);playChime();updateDim();
    }else if(wasOpen){
        duck(false);
        if(!complete){letterEl.hidden=true;updateDim();return}
        STATE.mode='TREE';STATE.focusTarget=null;
        dissolve(letterEl.querySelector('.letter-card').getBoundingClientRect());
        letterEl.classList.add('leaving');playChime();
        setTimeout(()=>{
            letterEl.hidden=true;updateDim();
            message(['愿你不止圣诞快乐','也愿你岁岁平安，日日欢喜'],6200);
            setTimeout(()=>{fireworks(13);playChime()},1800);
            setTimeout(showEndPrompt,6800);
        },900);
    }
}

/* ---------- 手势教练 / 顶部提示 ---------- */

function showCoach() {
    if (!coachEl) return;
    coachEl.hidden=false;
}

function hideCoach() {
    if (coachEl) coachEl.hidden = true;
}

function markGesture(type) {
    if (!coachEl) return;
    const row = coachEl.querySelector(`.coach-row[data-g="${type}"]`);
    if (row) row.classList.add('done');
    const done = coachEl.querySelectorAll('.coach-row.done').length;
    const foot = document.getElementById('coach-foot');
    if (foot && done === coachEl.querySelectorAll('.coach-row:not([hidden])').length) {
        foot.textContent = '都学会啦，可以拆开信了';
        setTimeout(hideCoach, 2500); // 学完自动收起，别一直挡着
    }
}

let toastTimer = 0, toastExit = 0;
function showToast(text) {
    if (!toastEl) return;
    clearTimeout(toastExit);toastEl.textContent = text;
    toastEl.hidden = false;
    requestAnimationFrame(() => toastEl.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toastEl.classList.remove('show');
        toastExit=setTimeout(() => { toastEl.hidden = true; }, 300);
    }, 2200);
}

/* ---------- 分享卡片 ---------- */

async function onCard(e) {
    const btn = e.currentTarget;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '生成中…';
    try {
        const ok = await saveCard();
        btn.textContent = ok ? '已生成' : '失败';
    } catch (err) {
        console.error('[tree] 生成分享卡片失败', err);
        btn.textContent = '失败';
    }
    setTimeout(() => {
        btn.textContent = label;
        btn.disabled = false;
    }, 1600);
}

/* ---------- 相册 + 拍照挂树 ---------- */

let snapBusy = false;

async function onSnap() {
    if (snapBusy) return;
    if (!captureWebcamFrame()) {
        showToast('先开启摄像头才能拍照');
        return;
    }
    snapBusy = true;
    startAudio();
    openViewfinder();
    await runCountdown();
    const canvas = captureWebcamFrame();
    closeViewfinder();
    flashScreen();
    playShutter();
    if (canvas && addCanvasPhoto(canvas)) {
        showToast('拍到啦，挂上树了');
        window.dispatchEvent(new Event('tree:start-reveal'));
    }
    snapBusy = false;
}

function openViewfinder() {
    clearTimeout(toastTimer); clearTimeout(toastExit);
    if (toastEl) { toastEl.hidden = true; toastEl.classList.remove('show'); }
    const vf = document.getElementById('viewfinder');
    const v = document.getElementById('viewfinder-video');
    const main = document.getElementById('webcam');
    if (!vf || !v) return;
    if (main && main.srcObject) {
        v.srcObject = main.srcObject;
        v.play().catch(() => {});
    }
    decorate();vf.hidden = false;
}

function closeViewfinder() {
    const vf = document.getElementById('viewfinder');
    const v = document.getElementById('viewfinder-video');
    if (v) {
        try {
            v.srcObject = null;
        } catch {
            // 忽略
        }
    }
    if (vf) vf.hidden = true;
}

async function runCountdown() {
    for(let n=3;n>0;n--){
        tick(n);playPop();
        await new Promise(resolve=>setTimeout(resolve,1000));
    }
}

function flashScreen() {
    const f = document.getElementById('flash');
    if (!f) return;
    f.hidden = false;
    requestAnimationFrame(() => f.classList.add('on'));
    setTimeout(() => {
        f.classList.remove('on');
        setTimeout(() => {
            f.hidden = true;
        }, 520);
    }, 70);
}

let undoTimer,progress;
const pending=[];
function showUndo(record,index,thumb){
    pending.push({record,index});
    const el=document.getElementById('undo'),btn=document.getElementById('undo-btn');
    const image=document.getElementById('undo-img');
    image.src=thumb;
    document.getElementById('undo-text').textContent='已删除 '+pending.length+' 张照片';
    btn.textContent=pending.length>1?'全部撤销':'撤销';
    el.hidden=false;
    clearTimeout(undoTimer);
    progress?.cancel();
    const duration=6000;
    progress=el.querySelector('.undo-time').animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],{duration,fill:'forwards'});
    function dismiss(){
        clearTimeout(undoTimer);progress.cancel();
        pending.length=0;el.hidden=true;btn.onclick=null;image.removeAttribute('src');
    }
    btn.onclick=async()=>{
        const batch=pending.slice().reverse();
        dismiss();
        let count=0;
        for(const entry of batch){
            if(await restore(entry.record,entry.index))count++;
        }
        showToast(count===batch.length?'已恢复 '+count+' 张照片':'部分照片未恢复，请检查相册容量');
    };
    undoTimer=setTimeout(dismiss,duration);
}

function buildGallery() {
    const grid = document.getElementById('gallery-grid');
    const empty = document.getElementById('gallery-empty');
    if (!grid) return;

    const items = getPhotoItems();
    grid.innerHTML = '';
    if (empty) empty.hidden = items.length > 0;

    items.forEach((item) => {
        const wrap = document.createElement('div');
        wrap.className = 'thumb-wrap';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'thumb';

        const img = document.createElement('img');
        img.alt = '回忆';
        img.loading = 'lazy';
        try {
            img.src = item.thumb ??= item.canvas.toDataURL('image/jpeg', 0.72);
        } catch {
            // 忽略异常
        }
        btn.appendChild(img);

        btn.addEventListener('click', () => {
            STATE.mode = 'FOCUS';
            STATE.focusTarget = item.mesh; STATE.revealPhotos=true; document.body.classList.remove('dim-scene');
            const g = document.getElementById('gallery');
            if (g) {
                g.classList.remove('open');
                g.setAttribute('aria-hidden', 'true');
            }
        });

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'thumb-del';
        del.textContent = '×';
        del.setAttribute('aria-label', '删除这张');
        del.addEventListener('click', (e) => {
            e.stopPropagation();
            const record=item.record;
            const index=getPhotoItems().indexOf(item);
            removePhoto(item.mesh);
            showUndo(record,index,img.src);
        });

        const pen=document.createElement('button');
        pen.className='edit-note';pen.textContent='寄语';
        pen.onclick=()=>{
            const dlg=document.querySelector('#annotation'),form=dlg.querySelector('form');
            form.elements.back.value=item.record.back||'';form.elements.day.value=item.record.date||'';
            form.elements.note.value=item.record.note||'';
            form.onsubmit=e=>{
                if(e.submitter.value==='save')annotate(item,form.elements.day.value,form.elements.note.value.trim(),form.elements.back.value.trim());
            };
            dlg.showModal();
        };
        const fav=document.createElement('button');fav.className='fav';
        fav.textContent=item.record.favorite?'★':'☆';fav.title='收藏到树的正面';fav.onclick=()=>favorite(item);
        wrap.append(fav,pen);
        wrap.appendChild(btn);
        wrap.appendChild(del);
        grid.appendChild(wrap);
    });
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
    if (typing||document.querySelector('dialog[open]')) return;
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

