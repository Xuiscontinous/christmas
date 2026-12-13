/**
 * 导出竖版「分享卡片」。
 * 关键：
 *  - 导出瞬间临时提高渲染分辨率再截帧 → 不糊；
 *  - 固定成一张海报比例（宽 1080，文字区固定高度），不会被竖屏撑得又高又空。
 */
import { composer, renderer, camera } from './scene.js';

export async function saveCard() {
    const gl = renderer.domElement;
    const container = document.getElementById('canvas-container');
    const cssW = (container && container.clientWidth) || window.innerWidth;
    const cssH = (container && container.clientHeight) || window.innerHeight;

    // 1) 用更高分辨率渲染一帧，用于导出
    const oldPR = renderer.getPixelRatio();
    const capPR = Math.min(3, Math.max(2, window.devicePixelRatio || 2));
    renderer.setPixelRatio(capPR);
    renderer.setSize(cssW, cssH, false);
    if (composer.setPixelRatio) composer.setPixelRatio(capPR);
    composer.setSize(cssW, cssH);
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
    composer.render();

    const srcW = gl.width;
    const srcH = gl.height;

    // 2) 按固定海报比例排版
    const CARD_W = 1080;
    const imgH = Math.round((CARD_W * srcH) / srcW); // 保持画面比例，不拉伸、不裁切
    const TEXT_H = 470;
    const CARD_H = imgH + TEXT_H;

    const canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // 背景
    const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
    bg.addColorStop(0, '#0b1c30');
    bg.addColorStop(1, '#050d18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // 高清帧缩小到卡片宽度（高质量下采样，所以清晰）
    ctx.drawImage(gl, 0, 0, CARD_W, imgH);

    // 3) 恢复渲染尺寸，别让页面一直停在高分辨率
    renderer.setPixelRatio(oldPR);
    renderer.setSize(cssW, cssH, false);
    if (composer.setPixelRatio) composer.setPixelRatio(oldPR);
    composer.setSize(cssW, cssH);
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
    composer.render();

    // 图片底部一小段渐隐，衔接文字
    const fadeH = Math.round(imgH * 0.12);
    const fade = ctx.createLinearGradient(0, imgH - fadeH, 0, imgH);
    fade.addColorStop(0, 'rgba(5, 13, 24, 0)');
    fade.addColorStop(1, 'rgba(5, 13, 24, 1)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, imgH - fadeH, CARD_W, fadeH);

    drawCardText(ctx, CARD_W, imgH, TEXT_H);
    drawFrame(ctx, CARD_W, CARD_H);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `christmas-card-${stamp}.png`;
    const opened = isIOS() ? window.open(url, '_blank') : clickDownload(url, filename);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return Boolean(opened);
}

function drawCardText(ctx, W, top, TEXT_H) {
    const s = W / 1080;
    const cx = W / 2;
    ctx.textAlign = 'center';

    // 分隔线 + 小星点
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.5)';
    ctx.lineWidth = 1 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 46 * s, top + 40 * s);
    ctx.lineTo(cx + 46 * s, top + 40 * s);
    ctx.stroke();

    // 标题
    ctx.shadowColor = 'rgba(252, 238, 167, 0.4)';
    ctx.shadowBlur = 24 * s;
    const g = ctx.createLinearGradient(0, top + 92 * s, 0, top + 150 * s);
    g.addColorStop(0, '#fff8dc');
    g.addColorStop(1, '#e2a54e');
    ctx.fillStyle = g;
    ctx.font = `700 ${Math.round(52 * s)}px 'Songti SC', 'STSong', 'Noto Serif SC', serif`;
    ctx.letterSpacing = `${Math.round(6 * s)}px`;
    ctx.fillText('秦梦婷 · 圣诞快乐', cx, top + 140 * s);

    // 祝福（行楷）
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

    // 日期
    ctx.shadowBlur = 0;
    ctx.letterSpacing = `${Math.round(2 * s)}px`;
    ctx.fillStyle = 'rgba(212, 175, 55, 0.6)';
    ctx.font = `400 ${Math.round(20 * s)}px ui-monospace, Menlo, monospace`;
    ctx.fillText('2026 · 圣诞夜', cx, top + TEXT_H - 26 * s);
}

/** 细金边，让整张图更像一张"成品贺卡" */
function drawFrame(ctx, W, H) {
    const inset = 14;
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
}

function clickDownload(url, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    link.click();
    return true;
}

function isIOS() {
    const ua = navigator.userAgent;
    return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
