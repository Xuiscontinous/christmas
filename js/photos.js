import {greetings} from './greetings.js';
/**
 * 照片：加载、做成金框拍立得、沿树身螺旋排布。
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { mainGroup } from './scene.js';
import { Particle, particleSystem } from './particle.js';
import { createPlaceholderTexture } from './utils.js';

/**
 * 黄金角。照片沿螺旋排布时只按高度算角度会退化：
 * 当照片数正好是 loops 的倍数（例如 3 张 / 3 圈），每张相差整圈，
 * 结果所有照片叠在同一条竖线上。叠加黄金角可以保证任意数量都均匀散开。
 */
import {store} from './store.js';
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const photoMeshGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();

const POLAROID_ASPECT = 0.8; // 卡片宽/高
let layoutQueued = false;

/**
 * 把一张图片画成宝丽来相纸（白框 + 底部留白 + 一行小字），返回纹理。
 * 按原比例完整显示照片。
 */
function makePolaroidTexture(image, caption) {
    const CARD_W = 448;
    const CARD_H = Math.round(CARD_W / POLAROID_ASPECT); // 560
    const PAD = 26;
    const photoW = CARD_W - PAD * 2;
    const photoH = photoW;

    const canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    const ctx = canvas.getContext('2d');

    // 相纸底色
    ctx.fillStyle = '#f2eee4';
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    const iw = image.width || 1;
    const ih = image.height || 1;
    const scale = Math.min(photoW / iw, photoH / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = PAD + (photoW - dw) / 2;
    const dy = PAD + (photoH - dh) / 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD, PAD, photoW, photoH);
    ctx.clip();
    try {
        ctx.drawImage(image, dx, dy, dw, dh);
    } catch {
        // 图片还没解码好时忽略
    }
    ctx.restore();

    // 照片内描边
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(PAD, PAD, photoW, photoH);

    // 底部留白（宝丽来相纸风格），不再写任何文字

    drawLabel(canvas,caption);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

export function initPhotos() {
    mainGroup.add(photoMeshGroup);
}

export function photoCount() {
    return photoMeshGroup.children.length;
}

/**
 * 启动时加载照片。
 *
 * 旧版本会盲扫 `./images/(1..200).jpg`，失败再试 `.png` —— 每次打开页面最多
 * 400 个 404，控制台和 Network 面板直接被刷满。现在改成读一个可选的
 * manifest.json：文件不存在就静默回退到示例图。
 */
/** 根据文件名生成相纸小字：相机/微信那种杂乱文件名就用统一文案，正常名字才显示。 */
function captionFromFilename(name) {
    const base = String(name).replace(/\.[^.]+$/, '');
    const generic =
        /^(img|dsc|dscn|pxl|screenshot|wx|mmexport|mvimg|vid|photo|image|wechat)[-_ ]?\d/i.test(base) ||
        /^[\d_\-\s]+$/.test(base);
    return generic || !base ? '我们的回忆' : base;
}

export async function loadInitialPhotos() {
    const entries=(await store('getAll'))||[];
    const records=entries.filter(r=>r.kind==='photo');
    
    const local=window.giftImages?.map(i=>i.name)??await readManifest();
    const urls=local.map(n=>'./images/'+n);
    for(const src of urls.slice(0,CONFIG.photos.maxCount)){
        const id='preset:'+src;
        const saved=records.find(r=>r.id===id); if(!saved?.deleted)await loadPhoto(window.giftImages?.find(i=>i.name===src.slice(9))?.src||src,saved||{id,kind:'photo',src,note:captionFromFilename(src.slice(9)),...greetings[src.slice(9)]});
    }
    if(!urls.length){
        for(let i=0;i<CONFIG.photos.placeholderCount;i++){
            const id='preset:card'+i;
            const saved=records.find(r=>r.id===id); if(saved?.deleted)continue;
            const texture=createPlaceholderTexture(i);
            addPhotoToScene(texture,saved||{id,kind:'photo',src:compress(texture.image),note:'圣诞快乐'});
        }
    }
    for(const record of records)if(!record.deleted&&!record.id.startsWith("preset:"))await loadPhoto(record.src,record);
}

async function readManifest() {
    try {
        const res = await fetch(CONFIG.preload.manifest, { cache: 'no-cache' });
        if (!res.ok) return [];
        const list = await res.json();
        return Array.isArray(list) ? list.filter((n) => typeof n === 'string') : [];
    } catch {
        // 没有 manifest 是完全正常的情况，不值得打扰用户
        return [];
    }
}

/** 加载一张图；无论成功失败都 resolve，这样调用方可以等「全部尝试完毕」。 */
function loadPhoto(url, caption, index) {
    return new Promise((resolve) => {
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                resolve(addPhotoToScene(texture, caption,index));
            },
            undefined,
            () => {
                console.warn(`[tree] 照片加载失败：${url}`);
                resolve(false);
            }
        );
    });
}

export function addPhotoToScene(texture, caption,index=photoItems.length) {
    if (photoCount() >= CONFIG.photos.maxCount) {
        texture.dispose();
        return false;
    }

    const image = texture.image;
    const record=typeof caption==='object'&&caption?caption:{
        kind:'photo',id:'local:'+Date.now()+Math.random(),src:compress(image),note:caption||'',date:''
    };
    if(record!==caption)store('put',record,record.id);
    caption=record;
    let polaroid;
    if (image && image.width) {
        polaroid = makePolaroidTexture(image, caption);
    } else {
        polaroid = makePolaroidTexture(createPlaceholderTexture(photoCount()).image, caption);
    }

    const width = 1.2;
    const height = width / POLAROID_ASPECT;

    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: polaroid, side: THREE.DoubleSide })
    );
    mesh.scale.setScalar(0.72);

    mesh.userData.favorite=record.favorite;
    photoMeshGroup.add(mesh);
    const particle = new Particle(mesh, 'PHOTO');
    particle.revealDelay = Math.min(.52, photoCount() * .08); // 被唤醒时的错落感
    particleSystem.push(particle);

    // 记录到相册（缩略图用它）
    photoItems.splice(index,0,{ mesh, canvas: polaroid.image, record });

    // 原始纹理已经画进相纸里了，可以释放
    texture.dispose();

    queueLayout();
    window.dispatchEvent(new Event('tree:photos-changed'));
    return true;
}

/** 相册里所有照片（缩略图 + 对应的 3D mesh）。 */
export const photoItems = [];
export function getPhotoItems() {
    return photoItems;
}

/** 删除一张照片：从树上、相册、粒子系统里一起移除，并重排剩余照片。 */
export function removePhoto(mesh) {
    if (!mesh) return;
    const pi = particleSystem.findIndex((p) => p.mesh === mesh);
    if (pi >= 0) particleSystem.splice(pi, 1);

    if (mesh.parent) mesh.parent.remove(mesh);
    if (mesh.material) {
        if (mesh.material.map) mesh.material.map.dispose();
        mesh.material.dispose();
    }
    if (mesh.geometry) mesh.geometry.dispose();

    const gi = photoItems.findIndex((it) => it.mesh === mesh);
    if(gi>=0){
        const {record}=photoItems.splice(gi,1)[0];
        if(record.id.startsWith('preset:'))store('put',{kind:'photo',id:record.id,deleted:true},record.id);
        else store('delete',record.id);
    }

    if (STATE.focusTarget === mesh) {
        STATE.focusTarget = null;
        if (STATE.mode === 'FOCUS') STATE.mode = 'TREE';
    }

    updatePhotoLayout();
    window.dispatchEvent(new Event('tree:photos-changed'));
}

/** 从摄像头当前画面截一张（镜像，和预览一致）。没有摄像头返回 null。 */
export function captureWebcamFrame() {
    const v = document.getElementById('webcam');
    if (!v || !v.srcObject || v.readyState < 2) return null;
    const w = v.videoWidth || 640;
    const h = v.videoHeight || 480;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.translate(w, 0);
    ctx.scale(-1, 1); // 镜像，和画面预览一致
    try {
        ctx.drawImage(v, 0, 0, w, h);
    } catch {
        return null;
    }
    return canvas;
}

/** 把一张 canvas（比如自拍）做成宝丽来挂上树。 */
export function addCanvasPhoto(canvas, caption) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return addPhotoToScene(texture, caption);
}

/**
 * 沿树的锥面把照片排成螺旋。
 * 每加一张就重排一次是 O(n²)，所以合并到下一个微任务里只跑一次。
 */
export function favorite(item){
    item.mesh.userData.favorite=item.record.favorite=!item.record.favorite;
    store('put',item.record,item.record.id);updatePhotoLayout();
    window.dispatchEvent(new Event('tree:photos-changed'));
}
function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    queueMicrotask(() => {
        layoutQueued = false;
        updatePhotoLayout();
    });
}

export function updatePhotoLayout() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (!photos.length) return;

    const fullH = CONFIG.particles.treeHeight;
    const h = fullH * 0.74;
    const stepY = h / photos.length;

    photos.forEach((p, i) => {
        const y = -h / 2 + stepY * i + stepY / 2;
        const normalizedH = (y + fullH / 2) / fullH;

        // 比树身半径再外扩 3，让照片浮在装饰物外面
        const r = Math.max(CONFIG.particles.treeRadius * (1.0 - normalizedH), 1.0) + 0.92;
        const angle = p.mesh.userData.favorite ? Math.PI/2-STATE.rotation.y+.38*Math.sin(i*3.8) : normalizedH * Math.PI * 2 * CONFIG.photos.loops + i * GOLDEN_ANGLE;

        p.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    });
}

export async function handleImageUpload(event) {
    const files = Array.from(event.target.files || []).filter((f) => f.type.startsWith('image/'));

    // 必须在任何早退之前清空：否则用户选了一个筛完为空的文件夹（比如里面都是
    // 浏览器报不出 MIME 的 .heic），再选同一个文件夹时 change 事件根本不会触发，
    // 按钮看起来就像坏了。
    event.target.value = '';
    // 选完文件后把焦点还给页面，否则之后按快捷键会落到这个隐藏的 input 上
    event.target.blur();

    if (!files.length) return;

    const room = CONFIG.photos.maxCount - photoCount();
    if (room <= 0) {
        console.warn(`[tree] 已达到 ${CONFIG.photos.maxCount} 张上限，忽略本次选择`);
        return;
    }
    if (files.length > room) {
        console.warn(`[tree] 选中 ${files.length} 张，只加载前 ${room} 张（上限 ${CONFIG.photos.maxCount}）`);
    }

    for(const file of files.slice(0,room)){
        const url=URL.createObjectURL(file);
        try{await loadPhoto(url,'')}finally{URL.revokeObjectURL(url)}
    }
}
function compress(img){
    const c=document.createElement('canvas');
    const scale=Math.min(1,1440/Math.max(img.width,img.height));
    c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
    g.drawImage(img,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',.82);
}
function drawLabel(c,record){
    const g=c.getContext('2d');
    g.fillStyle='#f2eee4';g.fillRect(0,426,448,134);
    g.textAlign='center';g.fillStyle='#573a2a';g.font='26px STKaiti,KaiTi,serif';
    g.fillText(record?.note||'',224,480,398);
    g.font='20px Georgia';g.fillText(record?.date||'',224,524);
}
export function annotate(item,date,note,back){
    Object.assign(item.record,{date,note,back}); item.mesh.userData.back=back;
    drawLabel(item.canvas,item.record);
    item.mesh.material.map.needsUpdate=true;
    item.thumb=null;
    store('put',item.record,item.record.id);
    window.dispatchEvent(new Event('tree:photos-changed'));
}
export async function restore(record,index){
    if(await loadPhoto(window.giftImages?.find(i=>'./images/'+i.name===record.src)?.src||record.src,record,index)){
        await store('put',record,record.id);
        return true;
    }
    return false;
}

