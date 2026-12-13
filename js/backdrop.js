/**
 * 背景：极光 + 雪山 + 松林 + 雪原。
 *
 * 目标效果（参考视频里的 "Aurora Noel"）是那种手绘/插画感的北欧夜景。
 * 做法是把整张夜景画到一张 2D canvas 上，再贴到一块「挂在相机上」的巨大平面上：
 *   - 挂在相机下 → 无论怎么转视角，背景始终固定在屏幕后面，像一张贴片；
 *   - 放在相机前方很远处（背对树）→ 树和粒子始终画在它上面，不会被挡。
 * 这样既不用改渲染器的透明/后期管线，也不会被雾吃掉（材质 fog=false）。
 */
import * as THREE from 'three';

const BACKDROP_DIST = 600;
const W = 1600;
const H = 900;

let mesh = null;
let cam = null;
let auroraMesh = null;
let auroraMat = null;
let auroraBaseW = 0;
let bdTime = 0;

export function createBackdrop(camera) {
    cam = camera;

    const texture = new THREE.CanvasTexture(paintBackdrop());
    texture.colorSpace = THREE.SRGBColorSpace;

    const material = new THREE.MeshBasicMaterial({
        map: texture,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
    });

    mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    mesh.position.set(0, 0, -BACKDROP_DIST);
    mesh.renderOrder = -1000;
    mesh.frustumCulled = false;

    camera.add(mesh);
    // 外观回退到 GitHub 那版：只保留静态极光背景，不再叠加会飘、会溢光的动态层
    // createAuroraOverlay(camera);
    layoutBackdrop();
    return mesh;
}

/** 会缓慢飘动的极光层（叠在静态背景前面，单独做动画）。 */
function createAuroraOverlay(camera) {
    const texture = new THREE.CanvasTexture(paintAuroraOnly());
    texture.colorSpace = THREE.SRGBColorSpace;

    auroraMat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 0.4,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
    });

    auroraMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), auroraMat);
    auroraMesh.position.set(0, 0, -BACKDROP_DIST + 8);
    auroraMesh.renderOrder = -999;
    auroraMesh.frustumCulled = false;
    camera.add(auroraMesh);
}

/** 每帧让极光轻轻横向飘动 + 呼吸。 */
export function updateBackdrop(dt) {
    if (!auroraMesh || !auroraMat) return;
    bdTime += dt;
    auroraMesh.position.x = Math.sin(bdTime * 0.12) * auroraBaseW * 0.05;
    auroraMat.opacity = 0.2 + 0.09 * (0.5 + 0.5 * Math.sin(bdTime * 0.5));
}

/** 只画极光（透明背景），给会动的叠加层用。 */
function paintAuroraOnly() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    drawAuroraRibbon(ctx, { baseY: H * 0.33, amp: 64, freq: 1.05, phase: 0.4, len: H * 0.18, hue: 150, alpha: 0.5, rayFreq: 9 });
    drawAuroraRibbon(ctx, { baseY: H * 0.27, amp: 92, freq: 0.75, phase: 2.1, len: H * 0.15, hue: 174, alpha: 0.4, rayFreq: 7 });
    drawAuroraRibbon(ctx, { baseY: H * 0.42, amp: 46, freq: 1.5, phase: 1.0, len: H * 0.10, hue: 284, alpha: 0.16, rayFreq: 12 });
    drawAuroraEdge(ctx, { baseY: H * 0.30, amp: 70, freq: 0.9, phase: 0.9, hue: 150 });
    drawAuroraRays(ctx, H * 0.30, H * 0.20);

    return canvas;
}

/** 相机 fov / 宽高比变化时，把背景平面重新撑满整个视锥。 */
export function layoutBackdrop() {
    if (!mesh || !cam) return;
    const vFov = THREE.MathUtils.degToRad(cam.fov);
    const h = 2 * BACKDROP_DIST * Math.tan(vFov / 2);
    const w = h * cam.aspect;
    mesh.scale.set(w, h, 1);
    mesh.position.z = -BACKDROP_DIST;

    auroraBaseW = w * 1.34;
    if (auroraMesh) {
        auroraMesh.scale.set(auroraBaseW, h * 1.16, 1);
        auroraMesh.position.set(0, 0, -BACKDROP_DIST + 8);
    }
}

/* ============================ 绘制 ============================ */

function paintBackdrop() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const rng = mulberry32(20261225);

    const horizon = H * 0.64;

    paintSky(ctx, horizon);
    paintStars(ctx, horizon, rng);
    paintMoon(ctx, rng);
    paintAurora(ctx);
    paintMountains(ctx, horizon, rng);
    paintPines(ctx, horizon + 8, rng);
    paintGround(ctx, horizon);
    paintVignette(ctx);

    return canvas;
}

function paintSky(ctx, horizon) {
    const g = ctx.createLinearGradient(0, 0, 0, horizon + 60);
    g.addColorStop(0, '#03101f');
    g.addColorStop(0.4, '#062338');
    g.addColorStop(0.72, '#0b3a4c');
    g.addColorStop(1, '#0f4457');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
}

function paintStars(ctx, horizon, rng) {
    for (let i = 0; i < 260; i++) {
        const x = rng() * W;
        const y = rng() * horizon * 0.95;
        const r = rng() * 1.4 + 0.3;
        const a = 0.25 + rng() * 0.6;
        ctx.beginPath();
        ctx.fillStyle = `rgba(220, 240, 255, ${a})`;
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    // 几颗比较亮的星带一点光晕
    for (let i = 0; i < 12; i++) {
        const x = rng() * W;
        const y = rng() * horizon * 0.8;
        const r = 2 + rng() * 2;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
        g.addColorStop(0, 'rgba(235, 248, 255, 0.9)');
        g.addColorStop(1, 'rgba(235, 248, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r * 5, 0, Math.PI * 2);
        ctx.fill();
    }
}

function paintMoon(ctx, rng) {
    const cx = W * 0.8;
    const cy = H * 0.16;
    const r = 34;

    // 光晕
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 4.5);
    glow.addColorStop(0, 'rgba(200, 230, 255, 0.55)');
    glow.addColorStop(0.4, 'rgba(150, 200, 240, 0.18)');
    glow.addColorStop(1, 'rgba(150, 200, 240, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 月牙：先画满月，再用天空色遮掉一块
    ctx.fillStyle = 'rgba(240, 248, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx + r * 0.5, cy - r * 0.28, r * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
}

function paintAurora(ctx) {
    // 先在一张离屏画布上画密集的竖向光带，再整体糊一次，比逐笔模糊快得多
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const o = off.getContext('2d');
    o.globalCompositeOperation = 'lighter';

    drawAuroraRibbon(o, { baseY: H * 0.33, amp: 64, freq: 1.05, phase: 0.4, len: H * 0.18, hue: 150, alpha: 0.55, rayFreq: 9 });
    drawAuroraRibbon(o, { baseY: H * 0.27, amp: 92, freq: 0.75, phase: 2.1, len: H * 0.15, hue: 174, alpha: 0.45, rayFreq: 7 });
    drawAuroraRibbon(o, { baseY: H * 0.42, amp: 46, freq: 1.5, phase: 1.0, len: H * 0.10, hue: 284, alpha: 0.18, rayFreq: 12 });

    ctx.save();
    ctx.filter = 'blur(16px)';
    ctx.globalAlpha = 0.95;
    ctx.drawImage(off, 0, 0);
    ctx.restore();

    // 再叠一层轻模糊，保留一点光带纹理
    ctx.save();
    ctx.filter = 'blur(5px)';
    ctx.globalAlpha = 0.55;
    ctx.drawImage(off, 0, 0);
    ctx.restore();

    // 极光亮边 + 竖向光线
    drawAuroraEdge(ctx, { baseY: H * 0.30, amp: 70, freq: 0.9, phase: 0.9, hue: 150 });
    drawAuroraRays(ctx, H * 0.30, H * 0.20);
}

function drawAuroraRibbon(ctx, { baseY, amp, freq, phase, len, hue, alpha, rayFreq }) {
    const step = 3;
    for (let x = 0; x <= W; x += step) {
        const t = x / W;
        const wave =
            Math.sin(t * Math.PI * 2 * freq + phase) * amp +
            Math.sin(t * Math.PI * 2 * freq * 0.5 + phase * 1.7) * amp * 0.4;
        const yc = baseY + wave;

        // 竖向明暗，模拟极光一丝一丝的光帘
        const ray = 0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 2 * rayFreq + phase * 3.0));
        const L = len * (0.6 + 0.8 * Math.abs(Math.sin(t * Math.PI * 2 * rayFreq * 0.5 + phase)));
        const a = alpha * (0.4 + 0.6 * ray);

        const g = ctx.createLinearGradient(0, yc - L, 0, yc + L);
        g.addColorStop(0, `hsla(${hue}, 100%, 78%, 0)`);
        g.addColorStop(0.45, `hsla(${hue}, 100%, 62%, ${a})`);
        g.addColorStop(0.55, `hsla(${hue + 15}, 100%, 58%, ${a})`);
        g.addColorStop(1, `hsla(${hue + 25}, 100%, 80%, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x, yc - L, step + 1, L * 2);
    }
}

/** 极光最亮的那条前沿，画成一条会发光、微微起伏的线。 */
function drawAuroraEdge(ctx, { baseY, amp, freq, phase, hue }) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(6px)';
    ctx.strokeStyle = `hsla(${hue}, 100%, 74%, 0.55)`;
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 6) {
        const t = x / W;
        const y = baseY + Math.sin(t * Math.PI * 2 * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
}

/** 几束从极光带向下洒的竖向光线。 */
function drawAuroraRays(ctx, baseY, span) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(10px)';
    for (let i = 0; i < 22; i++) {
        const x = (i / 22) * W + Math.sin(i * 12.9) * 30;
        const h = span * (0.6 + Math.abs(Math.sin(i * 5.3)) * 0.9);
        const g = ctx.createLinearGradient(0, baseY - h * 0.3, 0, baseY + h);
        g.addColorStop(0, 'rgba(120, 255, 200, 0.16)');
        g.addColorStop(1, 'rgba(120, 255, 200, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, baseY - h * 0.3, 10, h);
    }
    ctx.restore();
}

function paintMountains(ctx, horizon, rng) {
    // 远山：偏蓝灰，带雪顶
    ridge(ctx, horizon + 6, H * 0.30, '#14313f', rng, true, 150);
    // 近山：更深，雪顶更明显
    ridge(ctx, horizon + 40, H * 0.24, '#0c2130', rng, true, 120);
}

function ridge(ctx, baseY, maxH, color, rng, snow, stepBase) {
    const peaks = [];
    let x = -40;
    ctx.beginPath();
    ctx.moveTo(-40, baseY);

    while (x < W + 40) {
        const peakX = x + stepBase * (0.5 + rng() * 0.6);
        const peakY = baseY - maxH * (0.5 + rng() * 0.5);
        const valleyX = peakX + stepBase * (0.5 + rng() * 0.5);
        const valleyY = baseY - maxH * (0.08 + rng() * 0.22);

        ctx.lineTo(peakX, peakY);
        ctx.lineTo(valleyX, valleyY);
        peaks.push({ x: peakX, y: peakY });
        x = valleyX;
    }

    ctx.lineTo(W + 40, baseY);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();

    if (snow) {
        peaks.forEach((p) => {
            const capW = 46 + rng() * 26;
            const capH = 30 + rng() * 20;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - capW, p.y + capH);
            // 锯齿状雪线
            for (let i = 0; i <= 4; i++) {
                const sx = p.x - capW + (capW * 2 * i) / 4;
                const sy = p.y + capH + (i % 2 === 0 ? 8 : -6);
                ctx.lineTo(sx, sy);
            }
            ctx.lineTo(p.x + capW, p.y + capH);
            ctx.closePath();
            ctx.fillStyle = 'rgba(226, 240, 250, 0.9)';
            ctx.fill();
        });
    }
}

function paintPines(ctx, baseY, rng) {
    for (let x = -20; x < W + 20; x += 24 + rng() * 10) {
        const h = 46 + rng() * 80;
        const w = 16 + rng() * 12;
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.lineTo(x + w / 2, baseY - h);
        ctx.lineTo(x + w, baseY);
        ctx.closePath();
        ctx.fillStyle = '#081a16';
        ctx.fill();

        // 雪尖
        ctx.beginPath();
        ctx.moveTo(x + w / 2, baseY - h);
        ctx.lineTo(x + w / 2 - w * 0.16, baseY - h + w * 0.4);
        ctx.lineTo(x + w / 2 + w * 0.16, baseY - h + w * 0.4);
        ctx.closePath();
        ctx.fillStyle = 'rgba(210, 232, 245, 0.75)';
        ctx.fill();
    }
}

function paintGround(ctx, horizon) {
    const g = ctx.createLinearGradient(0, horizon + 20, 0, H);
    g.addColorStop(0, '#124553');
    g.addColorStop(0.35, '#0b2b39');
    g.addColorStop(1, '#050f18');
    ctx.fillStyle = g;
    ctx.fillRect(0, horizon + 20, W, H - horizon - 20);

    // 地平线上极光的倒映：一条横向柔光
    const glow = ctx.createLinearGradient(0, horizon + 20, 0, horizon + 150);
    glow.addColorStop(0, 'rgba(70, 220, 170, 0.35)');
    glow.addColorStop(1, 'rgba(70, 220, 170, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizon + 20, W, 160);

    // 雪原上的一点点高光
    const sheen = ctx.createRadialGradient(W * 0.5, horizon + 120, 20, W * 0.5, horizon + 120, W * 0.5);
    sheen.addColorStop(0, 'rgba(150, 210, 220, 0.18)');
    sheen.addColorStop(1, 'rgba(150, 210, 220, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, horizon + 20, W, H - horizon - 20);
}

function paintVignette(ctx) {
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
}

/** 固定种子的伪随机，保证每次刷新是同一片山。 */
function mulberry32(a) {
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
