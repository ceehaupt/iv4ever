import { Buffer, BufferUsage, Geometry, Mesh, Shader, State, type UniformGroup } from 'pixi.js';
import { MAX_FIGURE_BONES, sampleFigureRig, type FigureRig } from './figureRig';
import { TILT } from './projection';

const COS_E=Math.sqrt(1-TILT*TILT),STRIDE=12;
/** Shared flash/smoke billboards and frozen arrow/bolt launches; no allocations during playback. */
export function gunfireGeometry(rig:FigureRig):Geometry|undefined {
  if(!rig.muzzles.length&&!rig.projectiles.length) return undefined;
  const vertices:number[]=[];
  for(const muzzle of rig.muzzles) for(const time of muzzle.burst?[0.3,0.4,0.5]:[0.3]) {
    for(let particle=0;particle<5;particle++) for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
      vertices.push(...muzzle.tip,...muzzle.direction,x,y,particle,time,muzzle.size,muzzle.bone);
    }
  }
  if(rig.projectiles.length) {
    // Freeze the release pose once. An arrow in flight must not follow the hand during recovery.
    const palette=new Float32Array(MAX_FIGURE_BONES*16);sampleFigureRig(rig,'attack',0.3,palette);
    for(const shot of rig.projectiles) {
      const m=shot.bone*16;
      const transform=(v:readonly number[],point:boolean)=>[0,1,2].map(i=>palette[m+i]*v[0]+palette[m+4+i]*v[1]+palette[m+8+i]*v[2]+(point?palette[m+12+i]:0));
      const origin=transform(shot.origin,true),direction=transform(shot.direction,false);
      for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) vertices.push(...origin,...direction,x,y,5,0.3,shot.length,0);
    }
  }
  const buffer=new Buffer({data:new Float32Array(vertices),usage:BufferUsage.VERTEX|BufferUsage.STATIC});
  return new Geometry({attributes:{
    aOrigin:{buffer,format:'float32x3',stride:STRIDE*4,offset:0},
    aDirection:{buffer,format:'float32x3',stride:STRIDE*4,offset:12},
    aCorner:{buffer,format:'float32x2',stride:STRIDE*4,offset:24},
    aEffect:{buffer,format:'float32x4',stride:STRIDE*4,offset:32},
  }});
}
const VERT=`#version 300 es
precision highp float;
in vec3 aOrigin;in vec3 aDirection;in vec2 aCorner;in vec4 aEffect;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
uniform mat4 uBones[${MAX_FIGURE_BONES}];
uniform float uScale;uniform float uYaw;uniform float uAttack;uniform float uQuality;
out vec2 vUV;out float vAge;out float vSmoke;out float vSeed;
void main(){
  float particle=aEffect.x;bool projectile=particle>4.5;bool smoke=particle>0.5&&!projectile;
  float age=(uAttack-aEffect.y-(smoke?0.015+particle*0.018:0.0))/(projectile?0.16:smoke?0.43:0.085);
  mat4 bone=uBones[int(aEffect.w+0.5)];
  vec3 p=projectile?aOrigin:(bone*vec4(aOrigin,1.0)).xyz,d=normalize(projectile?aDirection:mat3(bone)*aDirection);
  float c=cos(uYaw),s=sin(uYaw);
  p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c);d=vec3(d.x*c-d.z*s,d.y,d.x*s+d.z*c);
  vec2 forward=vec2(d.x,-d.y*${COS_E}+d.z*${TILT});
  float projectedLength=length(forward);
  forward=length(forward)>0.05?normalize(forward):vec2(1.0,0.0);
  vec2 across=vec2(-forward.y,forward.x);
  if(smoke){p+=d*(0.2+max(age,0.0)*2.1*aEffect.z);p.y+=max(age,0.0)*(1.1+particle*0.6);p.x+=sin(particle*5.0)*age*0.65;}
  if(projectile){p+=d*max(age,0.0)*24.0;p.y-=max(age,0.0)*max(age,0.0)*1.25;}
  vec2 projected=vec2(p.x,-p.y*${COS_E}+p.z*${TILT})*uScale;
  float radius=aEffect.z*(smoke?0.3+max(age,0.0)*1.25:1.0);
  projected+=(projectile?forward*aCorner.x*aEffect.z*0.5*projectedLength+across*aCorner.y*0.7:
    smoke?aCorner*radius:forward*(aCorner.x+1.0)*radius*1.6+across*aCorner.y*radius*0.65)*uScale;
  mat3 mvp=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix;
  float depth=p.z*${COS_E}+p.y*${TILT};
  float z=(mvp*vec3(0.0,0.0,1.0)).y*0.65-depth*uScale*abs(mvp[1][1])*0.65;
  gl_Position=vec4((mvp*vec3(projected,1.0)).xy,clamp(z-0.00005,-0.98,0.98),1.0);
  vUV=aCorner;vAge=age;vSmoke=projectile?2.0:smoke?1.0:0.0;vSeed=particle;
  if(uAttack<0.0||uAttack>=1.0||age<0.0||age>1.0||(uQuality<0.5&&smoke&&particle>1.5))gl_Position=vec4(3.0,3.0,1.0,1.0);
}`;
const FRAG=`#version 300 es
precision highp float;
in vec2 vUV;in float vAge;in float vSmoke;in float vSeed;
uniform vec4 uColor;out vec4 finalColor;
void main(){
  float radius=length(vUV);float alpha;vec3 color;
  if(vSmoke>1.5){
    float aa=max(fwidth(vUV.y),0.015);
    float shaft=(1.0-smoothstep(0.13-aa,0.13+aa,abs(vUV.y)))*step(-0.94,vUV.x)*step(vUV.x,0.8);
    float tip=step(0.55,vUV.x)*(1.0-smoothstep((1.0-vUV.x)*1.2-aa,(1.0-vUV.x)*1.2+aa,abs(vUV.y)));
    float featherWidth=max(0.0,0.42*(1.0-abs((vUV.x+0.78)/0.18)));
    float feather=step(-0.96,vUV.x)*step(vUV.x,-0.6)*(1.0-smoothstep(featherWidth-aa,featherWidth+aa,abs(vUV.y)));
    alpha=max(shaft,max(tip,feather))*(1.0-smoothstep(0.84,1.0,vAge));
    color=vUV.x>0.55?vec3(0.8,0.85,0.84):vUV.x< -0.6?vec3(0.94,0.91,0.79):vec3(0.73,0.52,0.3);
  }else if(vSmoke>0.5){
    float noise=0.86+0.14*sin(vUV.x*9.0+vSeed)*sin(vUV.y*8.0-vAge*3.0);
    alpha=(1.0-smoothstep(0.2,0.95,radius))*sin(vAge*3.14159)*0.22*noise;
    color=mix(vec3(0.38,0.36,0.32),vec3(0.71,0.72,0.72),vAge);
  }else{
    float flame=abs(vUV.y)*(1.0+0.7*(vUV.x+1.0))+abs(vUV.x)*0.36;
    alpha=(1.0-smoothstep(0.1,0.8,flame))*(1.0-vAge)*0.98;
    color=mix(vec3(1.0,0.37,0.045),vec3(1.0,0.98,0.72),1.0-smoothstep(0.05,0.55,radius));
  }
  if(alpha<0.004)discard;
  finalColor=vec4(color*alpha,alpha)*uColor;
}`;

export function gunfireMesh(geometry:Geometry,uniforms:UniformGroup):Mesh<Geometry,Shader> {
  const shader=Shader.from({gl:{vertex:VERT,fragment:FRAG,name:'unit-muzzle-effects'},resources:{figureUniforms:uniforms}});
  const state=new State();state.depthTest=true;state.depthMask=false;
  const mesh=new Mesh({geometry,shader,state});mesh.visible=false;
  mesh.label='unitGunfire';
  mesh.on('destroyed',()=>shader.destroy());return mesh;
}
