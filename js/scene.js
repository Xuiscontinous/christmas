/**
 * Three.js 场景搭建：渲染器、相机、灯光、环境贴图、Bloom 后期、鼠标轨道控制。
 *
 * 这里导出的 scene / camera / mainGroup 等是 ES Module 的 live binding，
 * 其他模块 import 后拿到的始终是 initScene() 赋值之后的实例。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CONFIG, STATE } from './config.js';
import { createBackdrop, layoutBackdrop } from './backdrop.js';

export let scene;
export let camera;
export let renderer;
export let composer;
export let controls;
/** 整棵树（装饰物 + 金尘 + 照片）都挂在这个 group 上，方便整体旋转。 */
export let mainGroup;

export const clock = new THREE.Clock();

let intro = null;

/** 开场运镜：从远处缓缓推近到正视角。 */
export function startIntro() {
    if (!camera || !controls) return;

    // 调试/截图用：?noanim=1 直接落到最终机位
    if (new URLSearchParams(location.search).has('noanim')) {
        camera.position.set(0, 2, CONFIG.camera.z);
        controls.target.set(0, 2, 0);
        controls.update();
        return;
    }

    intro = {
        active: true,
        t: 0,
        dur: 2.8,
        fromZ: camera.position.z,
        fromY: camera.position.y,
        toZ: CONFIG.camera.z,
        toY: 2,
    };
    controls.enabled = false;
}

export function updateIntro(dt) {
    if (!intro || !intro.active) return;
    intro.t += dt;
    const p = Math.min(intro.t / intro.dur, 1);
    const e = 1 - Math.pow(1 - p, 3); // easeOutCubic

    camera.position.z = intro.fromZ + (intro.toZ - intro.fromZ) * e;
    camera.position.y = intro.fromY + (intro.toY - intro.fromY) * e;
    camera.lookAt(controls.target);

    if (p >= 1) {
        intro.active = false;
        controls.enabled = true;
        controls.update();
    }
}

export function initScene() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.colors.bg);
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, 0.015);

    const vw = (container && container.clientWidth) || window.innerWidth;
    const vh = (container && container.clientHeight) || window.innerHeight;

    camera = new THREE.PerspectiveCamera(42, vw / vh, 0.1, 1000);
    // 一开始站远一点，由 startIntro() 缓缓推近，形成开场运镜
    camera.position.set(0, 6, 74);

    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio));
    renderer.setSize(vw, vh, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.5;
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    scene.add(mainGroup);

    // 相机要进场景图，挂在上面的极光背景才会被渲染
    scene.add(camera);

    setupBackdrop();
    setupEnvironment();
    setupLights();
    setupControls();
    setupPostProcessing();
    onResize();

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    // 移动端首帧拿到的尺寸可能不准，稍后再校正两次
    setTimeout(onResize, 200);
    setTimeout(onResize, 700);
}

function setupBackdrop() {
    // 背景画失败也不能影响整棵树，兜底成原来的纯色夜空
    try {
        createBackdrop(camera);
    } catch (err) {
        console.warn('[tree] 极光背景生成失败，沿用纯色夜空', err);
    }
}

function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const innerLight = new THREE.PointLight(0xffaa00, 4.0, 26);
    innerLight.position.set(0, 4, 0);
    mainGroup.add(innerLight);

    // 树身中段再补一盏暖光，让整棵树由内而外地亮起来
    const coreLight = new THREE.PointLight(0xffd27a, 2.5, 22);
    coreLight.position.set(0, -2, 0);
    mainGroup.add(coreLight);

    const spotGold = new THREE.SpotLight(0xffcc66, 1200);
    spotGold.position.set(30, 40, 40);
    spotGold.angle = 0.5;
    spotGold.penumbra = 0.5;
    scene.add(spotGold);

    // 蓝色背光，营造月光感
    const spotBlue = new THREE.SpotLight(0x6688ff, 800);
    spotBlue.position.set(-30, 20, -30);
    scene.add(spotBlue);

    const fill = new THREE.DirectionalLight(0xffeebb, 0.8);
    fill.position.set(0, 0, 50);
    scene.add(fill);
}

/**
 * 鼠标 / 触摸控制。
 * 之前的版本 import 了 OrbitControls 却从未实例化，所以没有摄像头时整个项目是不能交互的。
 */
function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.touches.ONE=THREE.TOUCH.ROTATE;
    controls.touches.TWO=THREE.TOUCH.DOLLY_PAN;
    controls.minDistance = CONFIG.camera.minDistance;
    controls.maxDistance = CONFIG.camera.maxDistance;
    controls.target.set(0, 2, 0);

    // 用户拖拽时暂停树的自转，松手后恢复，避免两种旋转叠加导致晕眩。
    controls.addEventListener('start', () => { STATE.userControllingCamera = true; });
    controls.addEventListener('end', () => { STATE.userControllingCamera = false; });

    controls.update();
}

function setupPostProcessing() {
    // Bloom 在所有档位都保留：这套「香槟金辉光」是项目的整个视觉基调，
    // 关掉之后画面会立刻发灰发平。它的开销主要跟分辨率走，
    // 所以低配档是靠降 pixelRatio 和粒子数来省，而不是砍掉辉光。
    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        1.5, 0.4, 0.85
    );
    bloomPass.threshold = 0.72;
    bloomPass.strength = 0.67;
    bloomPass.radius = 0.45;

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);
}

function onResize() {
    const container = document.getElementById('canvas-container');
    const vw = (container && container.clientWidth) || window.innerWidth;
    const vh = (container && container.clientHeight) || window.innerHeight;
    camera.aspect = vw / vh;
    camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(Math.max(vh<540?.47:.392, .252/camera.aspect)));
    camera.clearViewOffset();
    if(vh<540) camera.setViewOffset(vw,vh,0,.065*vh,vw,vh);
    camera.updateProjectionMatrix();
    renderer.setSize(vw, vh, false);
    composer.setSize(vw, vh);
    layoutBackdrop();
}
