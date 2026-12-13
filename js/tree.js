/**
 * 树身：装饰物（方块 / 球 / 拐杖糖）、顶端的星星、悬浮金尘。
 *
 * 装饰物和金尘全部走 InstancedMesh：同一种「几何体 + 材质」的组合只提交一次
 * draw call。合起来 3500 个粒子从 3500 次 draw call 降到 6 次，
 * 这是中低端设备能跑满帧的关键。
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { mainGroup, camera, clock } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture, createGlowTexture, createNeedleTexture, damp } from './utils.js';

let star = null;
let starHalo = null;   // 树顶的暖金光晕
let foliage = null;    // 树身的针叶层（让树看起来更饱满）
let garland = null;    // 沿树身螺旋缠绕的灯串
let groundGlow = null; // 树下的一滩柔光
let flash = 0;         // 庆祝闪光（第一次识别到手时绽放）

/** 让整棵树「绽放」一下（第一次看到手时调用）。 */
export function celebrate() {
    flash = 1;
}

export function createTree() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        sphere: new THREE.SphereGeometry(0.5, 32, 32),
        box: new THREE.BoxGeometry(0.55, 0.55, 0.55),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.08, 8, false),
    };

    const mat = {
        gold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.champagneGold,
            metalness: 1.0, roughness: 0.1,
            envMapIntensity: 2.0,
            emissive: 0x6a4a08, emissiveIntensity: 0.7,
        }),
        green: new THREE.MeshStandardMaterial({
            color: 0x2f7a4b,
            metalness: 0.3, roughness: 0.6,
            emissive: 0x0a3a1a, emissiveIntensity: 0.4,
        }),
        red: new THREE.MeshPhysicalMaterial({
            color: 0xd23b42,
            metalness: 0.4, roughness: 0.15, clearcoat: 1.0,
            emissive: 0x6a1016, emissiveIntensity: 0.45,
        }),
        blue: new THREE.MeshStandardMaterial({
            color: 0x3f6fb0,
            metalness: 0.6, roughness: 0.2,
            emissive: 0x101f66, emissiveIntensity: 0.4,
        }),
        cane: new THREE.MeshStandardMaterial({ map: createCaneTexture(), roughness: 0.4 }),
    };

    // 每种装饰物的出现权重（红绿金为主，点缀蓝与拐杖糖）
    const kinds = [
        { type: 'GOLD_SPHERE', geo: geo.sphere, mat: mat.gold,  weight: 0.26 },
        { type: 'RED',         geo: geo.sphere, mat: mat.red,   weight: 0.22 },
        { type: 'GREEN_SPHERE',geo: geo.sphere, mat: mat.green, weight: 0.18 },
        { type: 'GOLD_BOX',    geo: geo.box,    mat: mat.gold,  weight: 0.14 },
        { type: 'RED_BOX',     geo: geo.box,    mat: mat.red,   weight: 0.09 },
        { type: 'BLUE',        geo: geo.sphere, mat: mat.blue,  weight: 0.07 },
        { type: 'CANE',        geo: geo.cane,   mat: mat.cane,  weight: 0.04 },
    ];

    // InstancedMesh 的容量必须提前确定，所以先掷骰子决定每种各有几个
    const assignments = rollKinds(kinds, CONFIG.particles.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            holder.scale.setScalar(0.4 + Math.random() * 0.5);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });

    star = createStar();
    mainGroup.add(star);

    // 下面都是为「更好看」加的装饰层，每一层只占一个 draw call：
    starHalo = createStarHalo();
    mainGroup.add(starHalo);

    // 调试：?hide=foliage,garland,... 可临时关掉某一层
    const hide = (new URLSearchParams(location.search).get('hide') || '').split(',');
    const skip = (name) => hide.includes(name);

    if (!skip('foliage')) createFoliage();
    if (!skip('garland')) createGarland();
    if (!skip('glow')) createGroundGlow();
    if (!skip('snowpatch')) createSnowPatch();
    if (!skip('gifts')) createGifts();
}

/** 按权重把 total 个名额分配给各种装饰物。 */
function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);

    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }

    return counts;
}

function makeInstancedMesh(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 粒子散开后会远超初始包围球，交给 GPU 画就好，不值得每帧重算
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    return registerInstancedMesh(mesh);
}

/**
 * 让星星始终正对镜头。
 *
 * 星星是一个沿 Z 轴挤出的扁平五角星，而整棵树是持续自转的 —— 每转过 90°
 * 就会看到它的侧面，变成一块没有形状的金片。做成 billboard 之后，
 * 无论树怎么转、用户怎么拖动视角，星星都保持完整的五角形。
 */
export function updateStar(dt = 0.016) {
    const t = clock.elapsedTime;
    flash = Math.max(0, flash - dt * 1.3);

    if (star) {
        star.lookAt(camera.position);
        // 外观回退到 GitHub 版本：明亮的金色五角星 + 呼吸
        star.material.emissiveIntensity = 1.0 + 0.35 * Math.sin(t * 1.6) + flash * 1.8;
    }

    // 树顶光环：明亮的暖金光晕（GitHub 版本观感）
    if (starHalo) {
        const s = 9.5 + 1.4 * Math.sin(t * 1.6) + flash * 7;
        starHalo.scale.set(s, s, 1);
        starHalo.material.opacity = 0.5 + 0.18 * Math.sin(t * 1.6) + flash * 0.5;
    }

    // 针叶和灯串只在「聚成树」时登场；散开 / 聚焦时平滑淡出，
    // 否则装饰物都飞走了，还留着一棵幽灵树会穿帮。
    const treeVisible = STATE.mode === 'TREE';
    const k = damp(9, dt);

    if (foliage) {
        foliage.material.opacity = THREE.MathUtils.lerp(foliage.material.opacity, treeVisible ? 0.95 : 0, k);
        foliage.visible = foliage.material.opacity > 0.02;
    }
    if (garland) {
        const twinkle = 0.82 + 0.18 * Math.sin(t * 4.0) + flash * 0.6;
        garland.material.opacity = THREE.MathUtils.lerp(garland.material.opacity, treeVisible ? twinkle : 0, k);
        garland.visible = garland.material.opacity > 0.02;
    }
    if (groundGlow) {
        groundGlow.material.opacity = 0.34 + 0.08 * Math.sin(t * 1.2);
    }
}

function createStar() {
    const shape = new THREE.Shape();
    const points = 5;
    const outerRadius = 1.5;
    const innerRadius = 0.7;

    for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.4,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.1,
        bevelSegments: 2,
    });
    geometry.center();

    const material = new THREE.MeshStandardMaterial({
        color: 0xffdd88,
        emissive: 0xffaa00, emissiveIntensity: 1.0,
        metalness: 1.0, roughness: 0,
    });

    const star = new THREE.Mesh(geometry, material);
    star.position.set(0, CONFIG.particles.treeHeight / 2 + 1.2, 0);
    return star;
}

/** 某高度处树的锥面半径（t=0 底部，t=1 顶部）。 */
function coneRadiusAt(t) {
    return Math.max(CONFIG.particles.treeRadius * (1 - t), 0.35);
}

/**
 * 树身针叶层：高密度绿点铺满整棵锥体，并按「层」做出一丛一丛的枝叶起伏。
 * 只用一个 Points，几万个点也才一次 draw call。
 */
function createFoliage() {
    const h = CONFIG.particles.treeHeight;
    const count = Math.floor(CONFIG.particles.count * 48);

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const cDark = new THREE.Color(0x08230f);
    const cMid = new THREE.Color(0x11602a);
    const cLight = new THREE.Color(0x2f9550);
    const cGold = new THREE.Color(0xffd966);
    const cIce = new THREE.Color(0xcdeeff);
    const tmp = new THREE.Color();

    // 固定的主光方向（世界坐标），用来在生成时把明暗「烘焙」进顶点色
    const L = new THREE.Vector3(-0.45, 0.82, 0.55).normalize();
    const tiers = 7;

    for (let i = 0; i < count; i++) {
        // 底部周长最大、最容易被画成「绿雾」，所以把点往底部倾斜，让表面密度均匀
        const t = Math.pow(Math.random(), 1.35);
        const yBase = -h / 2 + 3.2;
        const yTop = h / 2 - 0.4;
        const y = yBase + t * (yTop - yBase) + (Math.random() - 0.5) * 0.6;

        // 分层：每一层越往下越宽，形成圣诞树一层层的枝叶
        const tt = (t * tiers) % 1;                     // 0 层顶 → 1 层底
        const scallop = 0.72 + 0.34 * tt;
        const baseR = Math.min(coneRadiusAt(t) * scallop, 6.4);

        // 往里填体积，不是一层空壳
        const rr = baseR * (0.05 + Math.pow(Math.random(), 0.7) * 0.98);
        const a = Math.random() * Math.PI * 2;

        const dirX = Math.cos(a);
        const dirZ = Math.sin(a);
        positions[i * 3] = dirX * rr;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = dirZ * rr;

        const depth = rr / Math.max(baseR, 0.001);      // 0 内芯 → 1 外缘
        const rnd = Math.random();
        if (rnd < 0.014) tmp.copy(cGold);
        else if (rnd < 0.026) tmp.copy(cIce);
        else tmp.copy(cDark).lerp(cMid, Math.min(depth * 1.35, 1)).lerp(cLight, Math.random() * 0.22 * depth);

        // 烘焙光照：把一个「向外 + 向上」的近似法线拿去和主光做点积，
        // 亮面偏暖偏亮、背光面偏冷偏暗；再按高度/内芯做假 AO，让树有体积和阴影。
        const nx = dirX;
        const ny = 1.6;
        const nz = dirZ;
        const nInv = 1 / Math.hypot(nx, ny, nz);
        const diff = Math.max(0, (nx * L.x + ny * L.y + nz * L.z) * nInv);

        const shade = 0.45 + 0.75 * diff;
        const ao = 0.55 + 0.45 * Math.min(Math.max((y - yBase) / (yTop - yBase), 0), 1);
        const depthF = 0.65 + 0.35 * depth;
        const k = shade * ao * depthF;

        const warmR = 0.68 + 0.55 * diff;
        const warmG = 0.8 + 0.34 * diff;
        const warmB = 1.02 - 0.12 * diff;

        colors[i * 3] = tmp.r * warmR * k;
        colors[i * 3 + 1] = tmp.g * warmG * k;
        colors[i * 3 + 2] = tmp.b * warmB * k;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
        size: 0.55,
        map: createNeedleTexture(),
        vertexColors: true,
        transparent: true,
        alphaTest: 0.3,
        opacity: 0.95,
        depthWrite: false,
        sizeAttenuation: true,
    });

    foliage = new THREE.Points(geometry, material);
    foliage.frustumCulled = false;
    mainGroup.add(foliage);
}

/** 贴紧树身缠绕的灯串：很多圈、小小的灯泡，暖金为主夹红绿彩灯。 */
function createGarland() {
    const h = CONFIG.particles.treeHeight;
    const turns = 18;
    const count = Math.max(380, Math.floor(CONFIG.particles.count * 0.72));

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [0xffd966, 0xffe6b3, 0xff5a6e, 0x8dffcf, 0xffb347, 0x6db6ff].map(
        (c) => new THREE.Color(c)
    );
    const tmp = new THREE.Color();

    // 灯串只缠绕在枝叶范围内，别再往下垂到地面
    const yBase = -h / 2 + 2.6;
    const yTop = h / 2 - 0.6;

    for (let i = 0; i < count; i++) {
        const t = i / (count - 1);                      // 0 底部 → 1 顶部
        const y = yBase + t * (yTop - yBase);
        // 半径收缩到枝叶内部，灯才会像「缠在树上」而不是飘在外面
        const r = coneRadiusAt(t) * 0.86 + 0.1;
        const a = t * turns * Math.PI * 2;

        positions[i * 3] = Math.cos(a) * r;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = Math.sin(a) * r;

        // 主色偏暖金，其余彩灯点缀
        tmp.copy(Math.random() < 0.68 ? palette[0] : palette[Math.floor(Math.random() * palette.length)]);
        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
        size: 0.26,
        map: createGlowTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 1.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
    });

    garland = new THREE.Points(geometry, material);
    garland.frustumCulled = false;
    mainGroup.add(garland);
}

/** 树顶星星背后的一团暖金光晕。 */
function createStarHalo() {
    const material = new THREE.SpriteMaterial({
        map: createGlowTexture(),
        color: 0xffd27a,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(0, CONFIG.particles.treeHeight / 2 + 1.2, 0);
    sprite.scale.set(9.5, 9.5, 1);
    return sprite;
}

/** 树身背后的一团冷色柔光，给树一个能「立住」的背景辉光。 */
function createGroundGlow() {
    const material = new THREE.SpriteMaterial({
        map: createGlowTexture('rgba(150, 190, 255, 0.9)', 'rgba(80, 120, 210, 0.35)'),
        color: 0x5f7fd0,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(0, -CONFIG.particles.treeHeight / 2 + 3, -6);
    sprite.scale.set(30, 22, 1);
    mainGroup.add(sprite);
    groundGlow = sprite;
}

/** 树底一片雪地：把树「放」在地上，而不是悬在水面。 */
function createSnowPatch() {
    const h = CONFIG.particles.treeHeight;
    const material = new THREE.MeshBasicMaterial({
        map: createGlowTexture('rgba(220, 236, 246, 0.8)', 'rgba(150, 195, 220, 0.3)'),
        color: 0xa9c6d6,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
    });
    const patch = new THREE.Mesh(new THREE.CircleGeometry(13, 48), material);
    patch.rotation.x = -Math.PI / 2;
    patch.position.y = -h / 2 + 2.9;
    mainGroup.add(patch);
}

/** 树下围成一圈的礼物盒；散开时和粒子一起飞向星云。 */
function createGifts() {
    const h = CONFIG.particles.treeHeight;
    const count = Math.max(14, Math.floor(CONFIG.particles.count * 0.02));

    const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
    const lidGeo = new THREE.BoxGeometry(1.12, 0.26, 1.12);
    lidGeo.translate(0, 0.52, 0);   // 盒子顶上的盖子

    const giftMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.25,
        roughness: 0.45,
        emissive: 0x140a04,
        emissiveIntensity: 0.6,
    });

    const body = new THREE.InstancedMesh(bodyGeo, giftMat, count);
    const lid = new THREE.InstancedMesh(lidGeo, giftMat.clone(), count);
    for (const m of [body, lid]) {
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.frustumCulled = false;
        mainGroup.add(m);
        registerInstancedMesh(m);
    }

    const palette = [0xb23a3a, 0x2f7a4a, 0xe8c766, 0x3f6fb0, 0xe6dcc9, 0x3f8a6b].map((c) => new THREE.Color(c));

    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.25;
        const radius = CONFIG.particles.treeRadius * 0.95 + Math.random() * 2.2;
        const gx = Math.cos(angle) * radius;
        const gz = Math.sin(angle) * radius;
        const gy = -h / 2 + 3.4 + Math.random() * 0.9;
        const s = 1.2 + Math.random() * 0.9;
        const spin = new THREE.Vector3(
            (Math.random() - 0.5) * 0.7,
            (Math.random() - 0.5) * 0.7,
            (Math.random() - 0.5) * 0.7
        );

        const tint = palette[i % palette.length];
        body.setColorAt(i, tint);
        lid.setColorAt(i, tint.clone().offsetHSL(0, 0, 0.07));

        // 盒身与盒盖当成两个粒子，但共享同一套树形/散开坐标与自转，
        // 这样无论聚合还是炸开，盖子都稳稳扣在盒子上。
        const holderB = new THREE.Object3D();
        holderB.scale.setScalar(s);
        const pBody = new Particle(holderB, 'GIFT', false, { mesh: body, index: i });
        pBody.posTree.set(gx, gy, gz);
        pBody.spinSpeed.copy(spin);

        const holderL = new THREE.Object3D();
        holderL.scale.setScalar(s);
        const pLid = new Particle(holderL, 'GIFT', false, { mesh: lid, index: i });
        pLid.posTree.copy(pBody.posTree);
        pLid.posScatter.copy(pBody.posScatter);
        pLid.spinSpeed.copy(spin);

        particleSystem.push(pBody, pLid);
    }

    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    if (lid.instanceColor) lid.instanceColor.needsUpdate = true;

    // 树底一团暖光，把礼物和树根一起照亮
    const baseLight = new THREE.PointLight(0xffb060, 3.2, 34, 2);
    baseLight.position.set(0, -h / 2 + 3, 0);
    mainGroup.add(baseLight);
}

/** 悬浮的金色尘埃，只在「散开」状态下可见。 */
export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.11, 0);
    const material = new THREE.MeshBasicMaterial({
        color: 0xffeebb,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
