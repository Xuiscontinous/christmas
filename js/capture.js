/**
 * 导出竖版「分享卡片」。
 * - 导出瞬间临时提高分辨率渲染一帧（不放大所以清晰），并用 try/finally 保证一定还原；
 * - 卡宽取 min(1080, 源宽)，保证只缩小不放大 → 不糊、也不吃爆显存；
 * - 生成后直接在页面里弹出图片（手机长按保存），不再依赖 window.open。
 */
import { composer, renderer, camera } from './scene.js';

export async function saveCard() {
    const gl = renderer.domElement;
    const container = document.getElementById('canvas-container');
    const cssW = (container && container.clientWidth) || window.innerWidth;
    const cssH = (container && container.clientHeight) || window.innerHeight;

    const oldPR = renderer.getPixelRatio();
    let cardCanvas = null;

    try {
        // 1) 高分辨率渲染一帧用于导出（最多 2x，避免手机显存爆）
        const capPR = Math.min(2, Math.max(1.5, window.devicePixelRatio || 2));
        renderer.setPixelRatio(capPR);
        renderer.setSize(cssW, cssH, false);
        if (composer.setPixelRatio) composer.setPixelRatio(capPR);
        composer.setSize(cssW, cssH);
        camera.aspect = cssW / cssH;
        camera.updateProjectionMatrix();
        composer.render();

        const srcW = gl.width;
        const srcH = gl.height;

        // 2) 排版：卡宽不超过源宽（只缩小不放大 → 清晰）
        const CARD_W = Math.min(1080, srcW);
        const s = CARD_W / 1080;
        const imgH = Math.round((CARD_W * srcH) / srcW);
        const TEXT_H = Math.round(470 * s);
        const CARD_H = imgH + TEXT_H;

        const canvas = document.createElement('canvas');
        canvas.width = CARD_W;
        canvas.height = CARD_H;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
        bg.addColorStop(0, '#0b1c30');
        bg.addColorStop(1, '#050d18');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, CARD_W, CARD_H);

        const photo=document.querySelector('#memory img');
        if(photo?.naturalWidth){
            ctx.filter='brightness(.55) blur(3px)';
            ctx.drawImage(gl,0,0,CARD_W,imgH);
            ctx.filter='none';
            const k=Math.min(CARD_W*.76/photo.naturalWidth,imgH*.68/photo.naturalHeight);
            const w=k*photo.naturalWidth,h=k*photo.naturalHeight,x=(CARD_W-w)/2,y=(imgH-h)/2;
            ctx.fillStyle='#fff8ed';ctx.fillRect(x-12*s,y-12*s,w+24*s,h+24*s);
            ctx.drawImage(photo,x,y,w,h);
        }else ctx.drawImage(gl, 0, 0, CARD_W, imgH);

        // 底部渐隐
        const fadeH = Math.round(imgH * 0.12);
        const fade = ctx.createLinearGradient(0, imgH - fadeH, 0, imgH);
        fade.addColorStop(0, 'rgba(5, 13, 24, 0)');
        fade.addColorStop(1, 'rgba(5, 13, 24, 1)');
        ctx.fillStyle = fade;
        ctx.fillRect(0, imgH - fadeH, CARD_W, fadeH);

        drawCardText(ctx, CARD_W, imgH, TEXT_H);
        drawFrame(ctx, CARD_W, CARD_H);

        cardCanvas = canvas;
    } finally {
        // 无论成功失败，都还原渲染尺寸
        renderer.setPixelRatio(oldPR);
        renderer.setSize(cssW, cssH, false);
        if (composer.setPixelRatio) composer.setPixelRatio(oldPR);
        composer.setSize(cssW, cssH);
        camera.aspect = cssW / cssH;
        camera.updateProjectionMatrix();
        composer.render();
    }

    if (!cardCanvas) return false;

    const blob = await new Promise((resolve) => cardCanvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `christmas-card-${stamp}.png`;

    const img = document.getElementById('card-img');
    const dl = document.getElementById('card-dl');
    const view = document.getElementById('card-view');
    if (img) img.src = url;
    if (dl) {
        dl.href = url;
        dl.download = filename;
    }
    if (view) view.hidden = false;
    window.__cardUrl = url;

    // 给足时间保存/下载，再释放
    setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch { /* 忽略 */ }
        window.__cardUrl = null;
    }, 120000);

    return true;
}

function drawCardText(ctx, W, top, TEXT_H) {
    const s = W / 1080;
    const cx = W / 2;
    ctx.textAlign = 'center';

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.5)';
    ctx.lineWidth = Math.max(1, 1 * s);
    ctx.beginPath();
    ctx.moveTo(cx - 46 * s, top + 40 * s);
    ctx.lineTo(cx + 46 * s, top + 40 * s);
    ctx.stroke();

    ctx.shadowColor = 'rgba(252, 238, 167, 0.4)';
    ctx.shadowBlur = 24 * s;
    const g = ctx.createLinearGradient(0, top + 92 * s, 0, top + 150 * s);
    g.addColorStop(0, '#fff8dc');
    g.addColorStop(1, '#e2a54e');
    ctx.fillStyle = g;
    ctx.font = `700 ${Math.round(52 * s)}px 'Songti SC', 'STSong', 'Noto Serif SC', serif`;
    ctx.letterSpacing = `${Math.round(6 * s)}px`;
    ctx.fillText('秦梦婷 · 圣诞快乐', cx, top + 140 * s);

    ctx.shadowBlur = 12 * s;
    ctx.shadowColor = 'rgba(255, 214, 130, 0.3)';
    ctx.fillStyle = '#ffe9b8';
    ctx.font = `400 ${Math.round(30 * s)}px 'STXingkai', '华文行楷', 'STKaiti', 'KaiTi', serif`;
    ctx.letterSpacing = `${Math.round(2 * s)}px`;
    const lines = [
        '愿你所求皆有回应，所行皆是坦途。',
        '愿快乐常伴左右，平安顺遂。',
        '天冷记得添衣，好好照顾自己。',
    ];
    lines.forEach((line, i) => {
        ctx.fillText(line, cx, top + 230 * s + i * Math.round(46 * s));
    });

    ctx.shadowBlur = 0;
    ctx.letterSpacing = `${Math.round(2 * s)}px`;
    ctx.fillStyle = 'rgba(212, 175, 55, 0.6)';
    ctx.font = `400 ${Math.round(20 * s)}px ui-monospace, Menlo, monospace`;
    ctx.fillText('2026 · 圣诞夜', cx, top + TEXT_H - 26 * s);
}

function drawFrame(ctx, W, H) {
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
    ctx.lineWidth = 2;
    const inset = Math.round(14 * (W / 1080));
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
}
