/**
 * 入口：按顺序搭好场景，先跑起渲染循环，再去后台加载手势模型。
 */
import { CONFIG, STATE, applyQuality } from './config.js';
import * as THREE from 'three';
import { initScene, composer, controls, mainGroup, clock, startIntro, updateIntro, renderer, camera } from './scene.js';
import { createTree, updateStar, celebrate, star } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos, getPhotoItems } from './photos.js';
import { updateParticles } from './particle.js';
import { initTouch, syncFocus } from './touch.js';
import { playScatter, playGather } from './audio.js';
import { initUI, hideLoader, setStatus } from './ui.js';
import { initDemo, isDemoMode, updateDemo } from './demo.js';
import { particleSystem } from './particle.js';
import { initMagic, frameMagic } from './magic.js';
import { updateBackdrop } from './backdrop.js';

function boot() {
    const tier = applyQuality();
    console.info(
        `[tree] 画质档位：${tier}（装饰物 ${CONFIG.particles.count} / 金尘 ${CONFIG.particles.dustCount} / 雪花 ${CONFIG.particles.snowCount}）` +
        ' · 可用 ?quality=high|medium|low 强制指定'
    );

    // 要在 initUI 之前确定，否则首次引导会盖在演示画面上
    initDemo(pickRandomPhoto);

    initScene();
    initTouch();
    createTree();

    createSnow();
    initPhotos();
    document.getElementById('webcam').addEventListener('playing',()=>document.body.classList.add('camera-on'));
    initMagic();
    initUI();

    // 调试 / 截图用：?mode=scatter 直接进入爆炸态，?mode=focus 拉近一张照片
    const params = new URLSearchParams(location.search);
    const forcedMode = params.get('mode');
    if (forcedMode === 'scatter' || forcedMode === 'focus') {
        STATE.mode = forcedMode.toUpperCase();
        document.body.classList.add('ui-hidden-all');
        const onb = document.getElementById('onboarding');
        if (onb) onb.hidden = true;
        if (forcedMode === 'focus') STATE.focusTarget = pickRandomPhoto();
    }

    // 关键：先让画面动起来再做别的。
    // 旧版本要 await 完 MediaPipe 才调 animate()，模型下载失败就是一片永久黑屏。
    animate();
    hideLoader();
    if(STATE.cine===undefined)startIntro();

    loadInitialPhotos();

    // 调试：?mode=focus 时，等照片加载完再挑一张聚焦
    if (forcedMode === 'focus') {
        const pick = setInterval(() => {
            const p = pickRandomPhoto();
            if (p) { STATE.focusTarget = p; clearInterval(pick); }
        }, 300); setTimeout(()=>clearInterval(pick),15000);
    }

    // 照片「被唤醒」：演示/直接进入/首次识别到手/跳过摄像头时开始逐张浮现
    if (isDemoMode() || forcedMode || params.has('nointro')) STATE.revealPhotos = true;
    window.addEventListener('tree:hand-first', () => { STATE.revealPhotos = true; });
    window.addEventListener('tree:start-reveal', () => { STATE.revealPhotos = true; });
    window.addEventListener('tree:celebrate', () => celebrate());

    if (isDemoMode()) return;

    // 摄像头由 UI 的「开启摄像头」按钮触发（先说明用途和隐私，再由用户点击授权）。
    // 这里只负责响应请求，不再一进页面就自动弹权限框。
    let gesturesStarted = false;
    window.addEventListener('tree:request-gestures', () => {
        if (gesturesStarted) return;
        gesturesStarted = true;
        setStatus('正在加载手势模型…');
        import('./gestures.js').then(m=>m.initGestures()).catch(e=>{console.warn(e);return false}).then((ok) => {
            if (ok) { STATE.revealPhotos = true; return; }
            gesturesStarted = false;
            window.dispatchEvent(new Event('tree:camera-failed'));
            console.info('[tree] 手势不可用，可用鼠标拖拽旋转、滚轮缩放，T / S 切换形态');
        });
    });
}

/** 随机挑一张照片作为 FOCUS 目标。 */
function pickRandomPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    return photos.length ? photos[Math.floor(Math.random() * photos.length)].mesh : null;
}

/** 点树上的照片 → 放大到眼前。 */
const mobile=matchMedia('(pointer:coarse)').matches;
const adaptive=!['high','medium','low'].includes(new URLSearchParams(location.search).get('quality'));
let frames=0, since=performance.now(), good=0, level=3, raf, previous;
function sample(now){
    frames++;
    if(now-since<2400)return;
    const fps=frames*1000/(now-since);
    since=now; frames=0;
    STATE.fps=Math.round(fps);
    document.getElementById('fps').textContent=STATE.fps+' FPS';
    const target=mobile?30:60;
    const next=fps<target*.91 ? Math.max(0,level-1) :
        fps>target*.97 && ++good>=3 ? Math.min(3,level+1):level;
    if(fps<=target*.97)good=0;
    if(!adaptive||next===level)return;
    good=0; level=next;
    STATE.density=[.4,.6,.8,1][level];
    const ratio=Math.min(devicePixelRatio,CONFIG.render.pixelRatio)*[.62,.74,.87,1][level];
    renderer.setPixelRatio(ratio);
    composer.setPixelRatio(ratio);
}
document.addEventListener('visibilitychange',()=>{
    cancelAnimationFrame(raf);
    if(!document.hidden){since=performance.now();frames=good=0;clock.getDelta();animate()}
});
// Move the camera along its viewing direction while retaining the original orbit.
const starButton=document.getElementById('star-trigger');
const starScreen=new THREE.Vector3();
function positionStarButton(){
    const active=star.visible&&mainGroup.visible&&STATE.mode==='TREE'&&!isDemoMode();
    if(starButton.hidden===active)starButton.hidden=!active;
    if(!active)return;
    star.getWorldPosition(starScreen).project(camera);
    const x=Math.round((1+starScreen.x)*innerWidth/2);
    const y=Math.round((1-starScreen.y)*innerHeight/2);
    starButton.style.transform='translate3d('+(x-42)+'px,'+(y-42)+'px,0)';
}
let orbit, pull=0;
function concertCamera(dt){
    const target=STATE.stagePull||0;
    if(!target&&!orbit)return;
    if(!orbit)orbit={position:camera.position.clone(),target:controls.target.clone()};
    pull+=(target-pull)*(STATE.stillStage?1:1-Math.exp(-dt*(target?2.6:5)));
    if(!target&&pull<.002){
        camera.position.copy(orbit.position);controls.target.copy(orbit.target);
        orbit=null;pull=0;return;
    }
    const distance=orbit.position.distanceTo(orbit.target);
    const depth=Math.max(50,26/Math.tan(camera.fov*Math.PI/360));
    controls.target.copy(orbit.target);
    controls.target.y+=(6.7-orbit.target.y)*pull;
    camera.position.copy(orbit.position).sub(orbit.target).setLength(distance+(depth-distance)*pull).add(controls.target);
}
function animate() {
    if(document.hidden)return;
    raf=requestAnimationFrame(animate);
    sample(performance.now());
    if(previous!==STATE.mode){
        if(previous && STATE.mode==='SCATTER') playScatter();
        if(previous && STATE.mode==='TREE') playGather();
        previous=STATE.mode;
        document.body.dataset.mode=previous;
    }
    syncFocus();

    let dt = Math.min(clock.getDelta(), 0.1); // 切回标签页时 dt 会很大，钳一下防止粒子瞬移

    frameMagic(dt);
    updateDemo(dt, pickRandomPhoto);

    updateRotation(dt);

    // 必须在 updateParticles 之前刷新：FOCUS 模式要把世界坐标换算回 mainGroup
    // 的局部坐标，而 matrixWorld 默认要等到 render() 才更新 —— 那样用的就是上一帧
    // 的朝向，被选中的照片在树旋转时会跟着飘而不是钉在镜头前。
    mainGroup.updateMatrixWorld(true);

    // 推进照片唤醒进度
    if (STATE.revealPhotos && STATE.photoReveal < 1) {
        STATE.photoReveal = Math.min(1, STATE.photoReveal + dt / 1.4);
    }

    updateParticles(dt, STATE.stageActive ? "TREE" : STATE.mode, STATE.focusTarget);
    updateSnow(dt);
    updateStar(dt);
    updateBackdrop(dt);

    updateIntro(dt);
    concertCamera(dt);
    controls.update();
    composer.render();
    positionStarButton();
}

/** 手势散开时由手的位置驱动旋转，否则缓慢自转。 */
function updateRotation(dt) {
    if (STATE.stageActive) {
        STATE.rotation.y+=dt*.075;STATE.rotation.x*=Math.exp(-dt*3);
    } else if (STATE.mode !== 'FOCUS' && STATE.mode !== 'HEART' && STATE.hand.detected && !STATE.userControllingCamera) {
        const targetY = STATE.rotation.y + STATE.hand.x * .65;
        const targetX = STATE.mode==='TREE'?0:STATE.hand.y*Math.PI*.2;
        STATE.rotation.y += (targetY - STATE.rotation.y) * 3.0 * dt;
        STATE.rotation.x += (targetX - STATE.rotation.x) * 3.0 * dt;
    } else if (!STATE.userControllingCamera) {
        const spin = STATE.mode === 'TREE' ? 0.15 : 0.1;
        STATE.rotation.y += spin * dt;
        if (STATE.mode === 'TREE') {
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.0 * dt;
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

boot();
