import * as T from 'three';
import {camera,controls,renderer} from './scene.js';
import {CONFIG} from './config.js';

const clamp=x=>Math.min(1,Math.max(0,x));
function ease(x){x=clamp(x);return x*x*(3-2*x)}
const view=new T.Vector3();
let vortex;
export function stage(t){
    const move=ease((t-1.4)/4.6),pull=ease((t-5.9)/1.6);
    const angle=-.86*(1-move),distance=50-10*move+6*pull;
    camera.position.set(Math.sin(angle)*distance,3.8-3.2*move+1.4*pull,Math.cos(angle)*distance);
    const horizon=Math.min(5,Math.max(1.8,24*Math.tan(camera.fov*Math.PI/360)-9.6));
    controls.target.set(0,horizon*(1-move)+2.2*move-.2*pull,0);
    camera.lookAt(controls.target);camera.updateMatrixWorld();
    if(!vortex&&t>=1.65&&t<6.95){
        const geometry=new T.BufferGeometry();
        const count=CONFIG.activeQuality==='low'?7800:15800;
        geometry.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:count*3},Math.random),3));
        const material=new T.ShaderMaterial({
            uniforms:{clock:{value:t},ratio:{value:renderer.getPixelRatio()}},
            transparent:true,depthWrite:false,blending:T.AdditiveBlending,
            vertexShader:`
            uniform float clock,ratio;
            varying vec3 tint;
            varying float alpha;
            void main(){
                float age=clock-1.65;
                float top=clamp((age-.22)/4.13,0.,1.);
                float s=position.x, n=position.y, k=position.z;
                float branch=step(.5,n);
                float sweep=fract(n*2.)-.5;
                float h=s;
                float glow=smoothstep(-.009,.03,top-h);
                float fuzz=pow(k,4.);
                float r=9.4*(1.-h)+.25;
                float angle=h*28.-clock*1.42+3.14159*branch;
                float y=-9.62+22.12*h;
                float radius=r*(.96+sweep*.08);
                float strength=1.;
                if(k<.62){
                    // Twin luminous ribbons, shedding individual sparks.
                    float lag=max(0.,top-h);
                    angle+=sweep*(.045+fuzz*2.2)+lag*.65;
                    radius+=sweep*.35+fuzz*5.*sin(n*172.);
                    y+=sweep*.18+fuzz*6.*cos(s*982.+clock);
                    strength=(.32+.92*exp(-lag*6.))*(.52+.48*sin(k*300.+age*5.));
                }else{
                    float rise=smoothstep(h-.28,h+.05,top);
                    angle=n*90.+clock*(1.+k)+rise*3.;
                    radius=mix(13.*s, r*(.48+.56*n),rise);
                    y=mix(-9.6,y,rise);
                    glow=smoothstep(h-.32,h-.09,top)*.38;
                    strength=.52+.46*sin(age*4.+n*78.);
                }
                float form=smoothstep(0.,.75,age);
                radius*=form;
                float scatter=smoothstep(5.98,7.,clock);
                radius+=scatter*(3.+13.*n);
                y+=scatter*(s-.38)*15.;
                vec3 p=vec3(cos(angle)*radius,y,sin(angle)*radius);
                vec4 mv=modelViewMatrix*vec4(p,1.);
                gl_Position=projectionMatrix*mv;
                gl_PointSize=clamp(ratio*(1.8+3.2*fract(s*171.))*41./max(10.,-mv.z),1.,9.);
                alpha=glow*strength*form*(1.-scatter);
                tint=mix(vec3(2.1,.72,.16),vec3(2.5,1.94,.77),s);
                if(branch>.5&&k<.62)tint=vec3(.68,1.63,2.1);
            }`,
            fragmentShader:`varying vec3 tint;varying float alpha;
            void main(){float d=length(gl_PointCoord-.5)*2.;
                gl_FragColor=vec4(tint,alpha*(exp(-4.5*d*d)+.24*exp(-18.*d*d)));
            }`
        });
        vortex=new T.Points(geometry,material);vortex.frustumCulled=false;vortex.renderOrder=5;
        camera.parent.add(vortex);
    }
    if(vortex)vortex.material.uniforms.clock.value=t;
    if(t>=7)release();
}
function release(){
    if(!vortex)return;
    vortex.removeFromParent();vortex.material.dispose();vortex.geometry.dispose();vortex=null;
}
export function resetStage(){
    release();camera.position.set(0,2,CONFIG.camera.z);controls.target.set(0,2,0);
    controls.update();
}
function halo(g,x,y,r,c,opacity,aspect=1){
    if(r<=0||opacity<=0)return;
    g.save();g.translate(x,y);g.scale(1,aspect);g.globalAlpha=clamp(opacity);
    const gradient=g.createRadialGradient(0,0,0,0,0,r);
    gradient.addColorStop(0,'#fff9e6');gradient.addColorStop(.1,c+'dd');
    gradient.addColorStop(.36,c+'50');gradient.addColorStop(1,c+'00');
    g.fillStyle=gradient;g.fillRect(-r,-r,2*r,2*r);g.restore();
}
function flare(g,x,y,r,power){
    halo(g,x,y,r,'#ffae36',power*.72);
    halo(g,x,y,r*2.7,'#ffb455',power,.022);
    halo(g,x,y,r*.07,'#ffda8b',power,14);
    halo(g,x,y,r*.19,'#ffefb3',power);
}
function ring(g,x,y,r,aspect,power){
    g.save();g.translate(x,y);g.scale(1,aspect);g.globalAlpha=clamp(power);
    g.strokeStyle='#ffe5a3';g.lineWidth=1.6;
    g.beginPath();g.arc(0,0,r,0,Math.PI*2);g.stroke();
    g.restore();
}
function explosion(g,x,y,r,age,color,amount){
    if(age<0||age>2.2)return;
    const p=1-Math.exp(-age*2.45);
    halo(g,x,y,r*.65,color,Math.exp(-age*5));
    g.strokeStyle=color;g.fillStyle='#fff2cd';
    for(let i=0;i<amount;i++){
        const a=i*2.39996, d=r*(.25+.75*((i*.754877)%1)),u=d*Math.cos(a),v=d*Math.sin(a);
        const life=1.15+(i*.1327)%1;
        if(age>life)continue;
        const px=x+p*u,py=y+p*v+age*age*r*.14;
        const l=.12*(1-p)+.008;
        g.globalAlpha=clamp(1-age/life)*(.78+.22*Math.cos(i+age*16));
        g.lineWidth=1+i%3*.3;g.beginPath();g.moveTo(px,py);g.lineTo(px-l*u,py-l*v-age*r*.021);g.stroke();
        if(i%3===0)g.fillRect(px-1,py-1,2,2);
    }
}
export function filmSky(g,t,w,h){
    const d=Math.min(w,h),base=view.set(0,-9.6,0).project(camera);
    const bx=(base.x+1)*w/2,by=(1-base.y)*h/2;
    g.save();g.globalCompositeOperation='lighter';
    // The falling ember ends at the projected foot of the tree.
    if(t<2.35){
        for(let i=88;i>=0;i--){
            const u=(t-.24-i*.006)/1.41;
            if(u<0||u>1)continue;
            const f=u*u*.62+.38*u;
            const x=bx+w*.53*(1-f),y=by-(by+h*.08)*(1-f)+.16*h*Math.sin(f*Math.PI);
            g.globalAlpha=(1-i/89)*.84;
            g.fillStyle=i%3?'#ffd17a':'#fff8e0';
            g.beginPath();g.arc(x,y,1+(1-i/90)*2,0,6.284);g.fill();
            g.fillRect(x+Math.sin(i*2.31)*.31*i,y+Math.cos(i*6.91)*i*.29,1.6,1.6);
            if(i===0)flare(g,x,y,d*.105,1);
        }
    }
    const a=t-1.65;
    if(a>=0&&a<2.1){
        flare(g,bx,by,d*.34,Math.exp(-a*2.8));
        ring(g,bx,by,d*.78*(1-Math.exp(-a*2)),.16,1-a/1.4);
        explosion(g,bx,by,d*.27,a,'#ffc257',100);
    }
    if(t>1.87&&t<6){
        const u=(t-1.87)/4.13;
        for(let i=0;i<2;i++){
            const theta=u*28-t*1.42+i*Math.PI, r=9.4*(1-u)+.25;
            view.set(Math.cos(theta)*r,-9.62+22.12*u,Math.sin(theta)*r).project(camera);
            halo(g,(1+view.x)*w/2,(1-view.y)*h/2,.078*d,i?'#68dfff':'#ffbd4e',.92);
        }
    }
    if(t>=6){
        view.set(0,12.48,0).project(camera);
        const x=(view.x+1)*w/2,y=(1-view.y)*h/2,k=t-6;
        flare(g,x,y,d*(.17+.24*Math.exp(-k*3)),Math.exp(-k*1.6));
        if(k<1.35)ring(g,x,y,d*.78*(1-Math.exp(-k*2.6)),1,.8*(1-k/1.35));
        explosion(g,x,y,d*.51,k,'#ffcf72',200);
        for(const [side,delay,color] of [[.19,.48,'#ffd385'],[.81,.78,'#8de6ff'],[.12,1.13,'#ffa484'],[.87,1.42,'#ffda77']]){
            explosion(g,w*side,h*(side<.15||side>.85?.47:.29),d*.221,k-delay,color,88);
        }
    }
    g.restore();
}

