
import * as THREE from 'three';
import { CONFIG, STATE } from './config.js';
import { camera, mainGroup, clock } from './scene.js';
import { damp } from './utils.js';

const axis=new THREE.Vector3(0,1,0);
const _tmpScale = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _invMatrix = new THREE.Matrix4();

const FOCUS_WORLD_POS = new THREE.Vector3(0, 2, 35);

export const particleSystem = [];

export const instancedMeshes = [];

export function registerInstancedMesh(mesh) {
    instancedMeshes.push(mesh);
    return mesh;
}

export class Particle {
    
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
        this.randomizeScatterPosition(this.isDust ? 5 : 9, this.isDust ? 28 : 24);

        if (this.type === 'PHOTO') {
            
            this.posTree.set(0, 0, 0);
            return;
        }

        const h = CONFIG.particles.treeHeight;
        
        const t = 1-Math.sqrt(Math.random());
        const y = t * (h-3.4) - h / 2+3.1;

        const rMax = Math.max(CONFIG.particles.treeRadius * (1.0 - t), 0.45);
        const angle = Math.random() * Math.PI * 2;
        const r = rMax * (0.84 + Math.random() * 0.17);

        this.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    }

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

if (this.type === 'PHOTO' && this.mesh.material && this.mesh.material.color) {
            this.mesh.material.color.setScalar(isFocused ? 0.72 : 1);
        }

        if(this.type==='PHOTO')this.mesh.visible=!isFocused;
        let target;
        if (isFocused) {
            
            _invMatrix.copy(mainGroup.matrixWorld).invert();
            target = camera.getWorldDirection(_tmpTarget).multiplyScalar(13 / Math.min(1,camera.aspect)).add(camera.position).applyMatrix4(_invMatrix);
        } else if (mode === 'SCATTER' || mode === 'FOCUS') {
            this.age=(this.age||0)+dt;
            const a=this.age, angle=Math.exp(-2*a)*Math.sin(4*a)*1.4;
            target=_tmpTarget.copy(this.posScatter).applyAxisAngle(axis,angle).multiplyScalar(1+.22*Math.sin(5*a)*Math.exp(-1.6*a));
        } else {
            this.age=0; target = this.posTree;
        }

        this.mesh.position.lerp(target, damp(isFocused ? 6.0 : 3.4, dt));

        if (mode === 'SCATTER') {
            this.mesh.rotation.x += this.spinSpeed.x * dt;
            this.mesh.rotation.y += this.spinSpeed.y * dt;
            this.mesh.rotation.z += this.spinSpeed.z * dt;
        } else if (mode === 'TREE') {
            if (this.type === 'PHOTO') {
                this.mesh.lookAt(camera.position);
                this.mesh.rotateZ(.09*Math.sin(this.mesh.id)+.065*Math.sin(1.25*clock.elapsedTime+this.mesh.id));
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
            if(this.shadow)this.shadow.visible=mode==="TREE"; this.mesh.updateMatrix();
            if(this.lid&&STATE.openBox?.i===this.instanced.index){
                const phase=Math.min(1,(STATE.magicTime-STATE.openBox.start)/1.65);
                this.mesh.matrix.elements[13]+=2.4*Math.sin(phase*Math.PI);
            }
            if(this.ribbons)for(const m of this.ribbons)m.setMatrixAt(this.instanced.index,this.mesh.matrix);
            this.instanced.mesh.setMatrixAt(this.instanced.index, this.mesh.matrix);
        }
    }

    targetScale(mode, isFocused) {
        if (this.isDust) {
            
            if (mode === 'TREE') return 0;
            return this.baseScale * (0.8 + 0.4 * Math.sin(clock.elapsedTime * 4 + this.mesh.id));
        }
        if (this.type === 'PHOTO') {
            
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

export function updateParticles(dt, mode, focusTarget) {
    for(const mesh of instancedMeshes){
        const cap=mesh.userData.capacity;
        if(cap)mesh.count=Math.ceil(cap*(.38+.62*(STATE.density||1)));
    }
    for(const p of particleSystem){
        if(p.instanced && p.instanced.index>=p.instanced.mesh.count)continue;
        p.update(dt,mode==='HEART'?'FOCUS':mode,focusTarget);
    }
    for (const m of instancedMeshes) m.instanceMatrix.needsUpdate = true;
}

