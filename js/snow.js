import * as T from 'three';
import {CONFIG, STATE} from './config.js';
import {camera,mainGroup,renderer} from './scene.js';
import {createSnowflakeTexture,createGlowTexture} from './utils.js';
const heart={value:0},time={value:0}, wind={value:0}, spread={value:0}, size={value:1};
let snow,dust;
// 按弧长采样，避免尖角处的金尘重叠成白斑。
function heartPath(count){
    const curve=new T.Curve();
    curve.arcLengthDivisions=1024;
    curve.getPoint=t=>{
        const u=t*2*Math.PI,c=Math.cos;
        return new T.Vector2(16*Math.sin(u)**3,13*c(u)-5*c(2*u)-2*c(3*u)-c(4*u)+2);
    };
    const points=new Float32Array(2*count);
    for(let i=0;i<count;i++)curve.getPointAt((i*.61803398875)%1).toArray(points,2*i);
    return new T.BufferAttribute(points,2);
}
function cloud(count,parent,texture,vertex,gold){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:count*3},()=>Math.random()),3));
    if(gold)geo.setAttribute("outline",heartPath(count));
    const mat=new T.ShaderMaterial({
        transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        uniforms:{heart,time,wind,spread,size,tex:{value:texture}},
        vertexShader:'attribute vec2 outline; uniform float heart,time,wind,spread,size; varying float light; void main(){'+vertex+'}',
        fragmentShader:'uniform float heart; uniform sampler2D tex; varying float light; void main(){vec4 c=texture2D(tex,gl_PointCoord); gl_FragColor=vec4(c.rgb*'+(gold?'mix(vec3(2.,1.76,1.48),vec3(1.08,.71,.34),heart)':'vec3(.8,.91,1.)')+',c.a*light);}'
    });
    const points=new T.Points(geo,mat);
    points.frustumCulled=false; parent.add(points);return points;
}
export function createSnow(){
    snow=cloud(CONFIG.particles.snowCount,camera,createSnowflakeTexture(),`
      float layer=floor(position.z*3.);
      float v=.026+.023*layer+.018*fract(position.z*3.);
      vec2 xy=fract(position.xy+vec2(.016*sin(time+position.z*180.)+wind*v,-time*v))*2.1-1.05;
      float z=75.-layer*29.;
      gl_Position=projectionMatrix*vec4(xy*z/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-z,1.);
      gl_PointSize=max(1.,size*(1.+layer*1.24)); light=.13+.105*layer;
    `,false);
    dust=cloud(CONFIG.particles.dustCount,mainGroup.parent,createGlowTexture(),`
      float a=position.x*6.283+time*.12+spread*1.6;
      float y=position.y*2.-1.;
      float r=sqrt(1.-y*y);
      vec3 p=vec3(cos(a)*r,y,sin(a)*r)*(6.+position.z*26.)*spread;
      vec4 mv=modelViewMatrix*vec4(p,1.);
      float pulse=1.+.044*pow(max(0.,sin(time*5.)),4.);
      vec2 shape=outline*(.538+.076*position.z)*pulse;
      shape+=vec2(y,position.x-.5)*.44;
      mv.xyz=mix(mv.xyz,vec3(shape,-43.+y),heart);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=mix(clamp(146.*size/max(1.,-mv.z),1.,9.),(2.2+3.4*position.x)*size,heart);
      light=spread*mix(.36+.22*sin(time*3.+a*50.),.81+.16*sin(time*2.+position.x*32.),heart);
    `,true);
}
export function updateSnow(dt){
    time.value+=dt;
    if(STATE.hand.detected)wind.value+=STATE.hand.x*dt*3;
    heart.value+=((STATE.mode==='HEART'?1:0)-heart.value)*(1-Math.exp(-5*dt));
    spread.value+=((STATE.mode==='TREE'?0:1)-spread.value)*(1-Math.exp(-3*dt));
    // 爱心用普通透明混合限制叠加亮度，散开时恢复加色。
    dust.material.blending=heart.value>.48?T.NormalBlending:T.AdditiveBlending;
    dust.visible=spread.value>.012;
    size.value=renderer.getPixelRatio()*STATE.snowScale*(.54+.46*T.MathUtils.smoothstep(STATE.cine??9,5,7));
    for(const obj of [snow,dust])obj.geometry.setDrawRange(0,Math.floor(obj.geometry.attributes.position.count*(STATE.density||1)));
}
export function setSnowDensity(level){STATE.snowScale=({light:.65,heavy:1.5})[level]||1}

