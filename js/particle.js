/**
 * 鍗曚釜绮掑瓙鐨勮涓猴細鍦ㄣ€屾爲褰€嶃€屾暎寮€銆嶃€岃仛鐒︺€嶄笁绉嶇洰鏍囦綅缃箣闂存彃鍊笺€?
 */
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { camera, mainGroup, clock } from './scene.js';
import { damp } from './utils.js';

/**
 * 澶嶇敤鐨勪复鏃跺璞°€?
 * 鍘熸潵鐨勫疄鐜版瘡涓矑瀛愭瘡甯ч兘 `new THREE.Vector3(s,s,s)`锛孎OCUS 妯″紡涓嬭繕瑕佸啀
 * `new THREE.Matrix4().invert()` 鈥斺€?3500 涓矑瀛?脳 60fps 灏辨槸姣忕浜屽崄澶氫竾涓?
 * 涓€娆℃€у璞★紝GC 鍘嬪姏鍏ㄦ氮璐瑰湪杩欎笂闈簡銆?
 */
const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();

/** FOCUS 妯″紡涓嬭閫変腑鐓х墖椋炲埌鐨勪綅缃紙涓栫晫鍧愭爣锛夈€?*/
const FOCUS_WORLD_POS = new THREE.Vector3(0, 2, 35);

export const particleSystem = [];

/** 鎵€鏈?InstancedMesh锛屾瘡甯х粺涓€缃竴娆?needsUpdate銆?*/
export const instancedMeshes = [];

export function registerInstancedMesh(mesh) {
    instancedMeshes.push(mesh);
    return mesh;
}

export class Particle {
    /**
     * @param {THREE.Object3D} mesh
     *   鐓х墖鏄湡姝ｅ湪鍦烘櫙鍥鹃噷鐨?Group锛涜楗扮墿鍜岄噾灏樺垯鏄?*娓哥鐨?Object3D**
     *   鈥斺€?瀹冧笉杩涘満鏅浘锛屽彧褰撲竴涓寔涔呯殑鍙樻崲瀹瑰櫒锛堜綅缃?/ 鏃嬭浆 / 缂╂斁锛夛紝
     *   姣忓抚鎶婂悎鎴愬ソ鐨勭煩闃靛啓杩涘搴?InstancedMesh 鐨勭 index 涓疄渚嬨€?
     *   杩欐牱 3500 涓矑瀛愪粠 3500 娆?draw call 鍘嬬缉鍒?6 娆°€?
     * @param {{mesh: THREE.InstancedMesh, index: number} | null} instanced
     */
    constructor(mesh, type, isDust = false, instanced = null) {
        this.mesh = mesh;
        this.type = type;
        this.isDust = isDust;
        this.instanced = instanced;

        this.posTree = new THREE.Vector3();
        this.posScatter = new THREE.Vector3();
        this.baseScale = mesh.scale.x;

        const speedMult = type === 'PHOTO' ? 0.3 : 2.0;
        this.spinSpeed = new THREE.Vector3(
            (Math.random() - 0.5) * speedMult,
            (Math.random() - 0.5) * speedMult,
            (Math.random() - 0.5) * speedMult
        );

        this.calculatePositions();
    }

    calculatePositions() {
        this.randomizeScatterPosition(this.isDust ? 16 : 15, this.isDust ? 28 : 26);

        if (this.type === 'PHOTO') {
            // 鐓х墖鐨勬爲褰綅缃敱 photos.js 鐨?updatePhotoLayout() 缁熶竴鎺掑竷
            this.posTree.set(0, 0, 0);
            return;
        }

        const h = CONFIG.particles.treeHeight;
        // 鍧囧寑鍒嗗竷鍦ㄦ暣妫甸敟浣撲笂锛堟棫鐨?pow 娆″箓浼氭妸瑁呴グ鐗╁爢鍦ㄥ簳閮ㄦ垨椤堕儴锛?
        const t = Math.random();
        const y = t * h - h / 2;

        const rMax = Math.max(CONFIG.particles.treeRadius * (1.0 - t), 0.45);
        const angle = Math.random() * Math.PI * 2;
        const r = rMax * (0.72 + Math.random() * 0.28);

        this.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    }

    /** 鍦ㄤ竴涓悆澹抽噷鍧囧寑鍙栫偣锛屼綔涓烘暎寮€鏃剁殑浣嶇疆銆?*/
    randomizeScatterPosition(minR, spread) {
        const r = minR + Math.random() * spread;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        this.posScatter.set(
            r * Math.sin(phi) * Math.cos(theta),
            r * Math.sin(phi) * Math.sin(theta),
            r * Math.cos(phi)
        );
    }

    update(dt, mode, focusTargetMesh) {
        const isFocused = mode === 'FOCUS' && this.mesh === focusTargetMesh;

        // 聚焦放大时把照片压暗一档，避免被 Bloom 过曝糊成一片白
        if (this.type === 'PHOTO' && this.mesh.material && this.mesh.material.color) {
            this.mesh.material.color.setScalar(isFocused ? 0.72 : 1);
        }

        let target;
        if (isFocused) {
            // 鎶婁笘鐣屽潗鏍囨崲绠楀洖 mainGroup 鐨勫眬閮ㄥ潗鏍囷紝杩欐牱鏍戞€庝箞杞収鐗囬兘鍋滃湪闀滃ご鍓?
            _invMatrix.copy(mainGroup.matrixWorld).invert();
            target = _tmpTarget.copy(FOCUS_WORLD_POS).applyMatrix4(_invMatrix);
        } else if (mode === 'SCATTER' || mode === 'FOCUS') {
            target = this.posScatter;
        } else {
            target = this.posTree;
        }

        this.mesh.position.lerp(target, damp(isFocused ? 5.0 : 2.0, dt));

        if (mode === 'SCATTER') {
            this.mesh.rotation.x += this.spinSpeed.x * dt;
            this.mesh.rotation.y += this.spinSpeed.y * dt;
            this.mesh.rotation.z += this.spinSpeed.z * dt;
        } else if (mode === 'TREE') {
            if (this.type === 'PHOTO') {
                this.mesh.lookAt(0, this.mesh.position.y, 0);
                this.mesh.rotateY(Math.PI);
            } else {
                const k = damp(1.0, dt);
                this.mesh.rotation.x = THREE.MathUtils.lerp(this.mesh.rotation.x, 0, k);
                this.mesh.rotation.z = THREE.MathUtils.lerp(this.mesh.rotation.z, 0, k);
                this.mesh.rotation.y += 0.5 * dt;
            }
        }

        if (isFocused) this.mesh.lookAt(camera.position);

        this.mesh.scale.lerp(_tmpScale.setScalar(this.targetScale(mode, isFocused)), damp(4, dt));

        if (this.instanced) {
            this.mesh.updateMatrix();
            this.instanced.mesh.setMatrixAt(this.instanced.index, this.mesh.matrix);
        }
    }

    targetScale(mode, isFocused) {
        if (this.isDust) {
            // 閲戝皹鍙湪鏁ｅ紑鏃跺嚭鐜帮紝鑱氭垚鏍戞椂缂╁埌 0 钘忚捣鏉?
            if (mode === 'TREE') return 0;
            return this.baseScale * (0.8 + 0.4 * Math.sin(clock.elapsedTime * 4 + this.mesh.id));
        }
        if (this.type === 'PHOTO') {
            // 鐓х墖"琚敜閱?锛氭寜杩涘害涓€寮犲紶娴嚭鏉?
            const reveal = this.photoRevealFactor();
            if (mode === 'SCATTER') return this.baseScale * 2.5 * reveal;
            if (mode === 'FOCUS') return isFocused ? 3.6 : this.baseScale * 0.8 * reveal;
            return this.baseScale * reveal;
        }
        if (mode === 'SCATTER') return this.baseScale * 0.62;
        if (mode === 'FOCUS') return isFocused ? 3.6 : this.baseScale * 0.8;
        return this.baseScale;
    }

    photoRevealFactor() {
        if (!STATE.revealPhotos) return 0;
        const delay = this.revealDelay || 0;
        const t = Math.min(Math.max((STATE.photoReveal - delay) / 0.45, 0), 1);
        return t * t * (3 - 2 * t);
    }
}

/** 姣忓抚鏇存柊鍏ㄩ儴绮掑瓙锛屾渶鍚庣粺涓€鎻愪氦瀹炰緥鐭╅樀銆?*/
export function updateParticles(dt, mode, focusTarget) {
    for (const p of particleSystem) p.update(dt, mode, focusTarget);
    for (const m of instancedMeshes) m.instanceMatrix.needsUpdate = true;
}
