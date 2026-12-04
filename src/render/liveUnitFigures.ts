import { Buffer, BufferUsage, Container, Geometry, Mesh, Rectangle, Shader, State, UniformGroup } from 'pixi.js';
import { track } from '../diag/diag';
import { rigFigure, sampleFigureRig, MAX_FIGURE_BONES, type FigureRig } from './figureRig';
import type { FigureAction } from './figureMotion';
import { VERTEX_FLOATS, type Figure } from './figures3d';
import { TILT } from './projection';
import { FIGURE_MATERIAL_GLSL } from './figureMaterials';
import { gunfireGeometry, gunfireMesh } from './figureGunfire';

const COS_E = Math.sqrt(1 - TILT * TILT);
const VERT = `#version 300 es
precision highp float;
in vec3 aPosition;
in vec3 aColor;
in float aTeam;
in vec3 aNormal;
in float aMaterial;
in float aBone;
in vec2 aBlendBone;
in float aAmmunition;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform mat4 uBones[${MAX_FIGURE_BONES}];
uniform float uYaw;
uniform float uScale;
uniform float uBreath;
uniform float uOutline;
out vec3 vNormal;
out vec3 vColor;
out vec3 vLocal;
out float vTeam;
out float vMaterial;
out float vHeight;
out float vAmmunition;
void main() {
  mat4 bone = uBones[int(aBone + 0.5)] * (1.0-aBlendBone.y) + uBones[int(aBlendBone.x+0.5)] * aBlendBone.y;
  vec3 rest = aPosition;
  float chest = smoothstep(11.5, 14.0, rest.y) * (1.0 - smoothstep(16.0, 18.0, rest.y));
  rest.xz *= 1.0 + chest * uBreath;
  vec3 p = (bone * vec4(rest, 1.0)).xyz;
  vec3 n = mat3(bone) * aNormal;
  float c = cos(uYaw), s = sin(uYaw);
  p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
  vNormal = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec2 projected = vec2(p.x, -p.y * ${COS_E} + p.z * ${TILT}) * uScale;
  float depth = p.z * ${COS_E} + p.y * ${TILT};
  // Depth within and between models; ordinary Pixi HUD elements retain their 2D ordering.
  float z = (mvp * vec3(0.0, 0.0, 1.0)).y * 0.65 - depth * uScale * abs(mvp[1][1]) * 0.65;
  gl_Position = vec4((mvp * vec3(projected, 1.0)).xy, clamp(z, -0.98, 0.98), 1.0);
  if(uOutline>0.0) {
    vec2 normal2d=vec2(vNormal.x,-vNormal.y*${COS_E}+vNormal.z*${TILT});
    vec2 direction=(mvp*vec3(normal2d,0.0)).xy;
    gl_Position.xy+=direction/max(length(direction),0.0001)*vec2(length(uProjectionMatrix[0].xy),length(uProjectionMatrix[1].xy))*uOutline;
    gl_Position.z+=0.00005;
  }
  vColor = aColor; vTeam = aTeam; vMaterial = aMaterial; vLocal = aPosition;
  vHeight = p.y;
  vAmmunition=aAmmunition;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColor;
in vec3 vLocal;
in float vTeam;
in float vMaterial;
in float vHeight;
in float vAmmunition;
uniform vec3 uTeam;
uniform vec4 uColor;
uniform float uQuality;
uniform float uOutline;
uniform float uAttack;
out vec4 finalColor;
${FIGURE_MATERIAL_GLSL}
void main() {
  if (vHeight < -0.01) discard;
  if(vAmmunition>0.5&&uAttack>=0.3&&uAttack<0.88) discard;
  if(uOutline>0.0) { finalColor=vec4(0.82,0.91,1.0,0.9)*uColor; return; }
  vec3 n = figureSurfaceNormal(vLocal,normalize(vNormal),floor(vMaterial+0.5),uQuality);
  vec3 light = normalize(vec3(-0.45, 0.8, 0.55));
  vec3 view = vec3(0.0, ${TILT}, ${COS_E});
  float mat = floor(vMaterial + 0.5);
  bool metal = mat == 4.0 || mat == 5.0 || mat == 7.0;
  float rough = figureRoughness(mat);
  float nl = max(dot(n, light), 0.0);
  float ambient = 0.31 + 0.14 * (n.y * 0.5 + 0.5);
  float textureShade = 1.0;
  if (mat == 0.0) textureShade = 0.97 + 0.03 * sin(vLocal.y * 52.0) * sin((vLocal.x + vLocal.z) * 47.0);
  if (mat == 3.0) textureShade = 0.92 + 0.08 * sin(vLocal.x * 2.0 + sin(vLocal.y * 0.7) + vLocal.z * 16.0);
  if (mat == 7.0) {
    vec2 weave = vec2(vLocal.z * 4.8 + mod(floor(vLocal.y * 5.6), 2.0) * 0.5, vLocal.y * 5.6);
    float ring = abs(length((fract(weave) - 0.5) * vec2(1.0, 1.35)) - 0.34);
    float fade = 1.0 - smoothstep(0.25, 1.0, max(fwidth(weave.x), fwidth(weave.y)));
    textureShade = mix(0.8, 0.48 + 0.52 * (1.0 - smoothstep(0.045, 0.14, ring)), fade);
  }
  vec3 halfVector = normalize(light + view);
  float nh = max(dot(n, halfVector), 0.0), nv = max(dot(n, view), 0.05);
  float a2 = pow(rough, 4.0), denom = nh * nh * (a2 - 1.0) + 1.0;
  float distribution = a2 / (3.14159 * denom * denom);
  float shine = min(0.65, distribution * (metal ? 0.52 : 0.035) * nl / (4.0 * nv + 0.2));
  // Only cloth and marked equipment take the owner's color; skin, steel and wood retain their materials.
  vec3 base = vTeam > 0.0 ? uTeam * (vTeam / 0.84) : vColor;
  vec3 illumination = vec3(0.87, 0.93, 1.0) * ambient + vec3(1.0, 0.96, 0.88) * nl * 0.66;
  if (vTeam > 0.0) illumination = mix(illumination, vec3(1.0), 0.36);
  vec3 color = base * illumination * textureShade * figurePatina(vLocal,mat,uQuality)
    + (metal ? base * 0.65 + 0.35 : vec3(1.0)) * shine;
  if(mat==1.0) color += base*vec3(0.035,0.012,0.006)*(1.0-nl);
  finalColor = vec4(min(color, vec3(1.0)), 1.0) * uColor;
}`;

interface Model { rig: FigureRig; geometry: Geometry; effects?:Geometry; scale: number; breathing: boolean; users: number }

/** One scene mesh, continuously skinned on the GPU. Its geometry is shared by all equivalent figures. */
export class LiveFigure {
  readonly mesh: Mesh<Geometry, Shader>;
  readonly palette = new Float32Array(MAX_FIGURE_BONES * 16);
  private readonly uniforms;
  private readonly shader: Shader;
  private outline?: { mesh: Mesh<Geometry, Shader>; uniforms: LiveFigure['uniforms'] };
  private readonly effects?:Mesh<Geometry,Shader>;
  private phase = -1;
  private action: FigureAction | undefined;
  private yaw = 0;
  private weight = 1;
  constructor(private readonly model: Model, color: number, facing: number, private readonly release: () => void, quality = 2) {
    this.uniforms = new UniformGroup({
      uBones: { value: this.palette, type: 'mat4x4<f32>', size: MAX_FIGURE_BONES },
      uYaw: { value: facing * Math.PI / 3, type: 'f32' },
      uScale: { value: model.scale, type: 'f32' },
      uBreath: { value: 0, type: 'f32' },
      uQuality: { value: quality, type: 'f32' },
      uOutline: { value: 0, type: 'f32' },
      uAttack: { value: -1, type: 'f32' },
      uTeam: { value: new Float32Array([((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255]), type: 'vec3<f32>' },
    });
    this.shader = Shader.from({ gl: { vertex: VERT, fragment: FRAG, name: 'live-unit-figure' }, resources: { figureUniforms: this.uniforms } });
    const state = new State();
    state.depthTest = true;
    state.depthMask = true;
    this.mesh = new Mesh({ geometry: model.geometry, shader: this.shader, state });
    this.mesh.boundsArea = new Rectangle(-40, -66, 80, 84);
    this.mesh.cullable = true;
    if(model.effects) {
      const effects=this.effects=gunfireMesh(model.effects,this.uniforms);
      this.mesh.on('added',(parent:Container)=>{
        effects.position.copyFrom(this.mesh.position);effects.scale.copyFrom(this.mesh.scale);effects.rotation=this.mesh.rotation;
        parent.addChild(effects);
      });
      this.mesh.on('removed',()=>effects.removeFromParent());
    }
    this.mesh.on('destroyed', () => { this.effects?.destroy();this.shader.destroy(); this.release(); });
    this.pose('idle', 0, facing);
  }
  /** One shared-geometry inverted hull, allocated only for a selected figure. */
  setSelected(selected: boolean, parent: Container): void {
    if(selected && !this.outline) {
      const uniforms=new UniformGroup({
        uBones:{value:this.palette,type:'mat4x4<f32>',size:MAX_FIGURE_BONES},
        uYaw:{value:this.uniforms.uniforms.uYaw,type:'f32'},uScale:{value:this.model.scale,type:'f32'},
        uBreath:{value:this.uniforms.uniforms.uBreath,type:'f32'},uQuality:{value:this.uniforms.uniforms.uQuality,type:'f32'},
        uOutline:{value:0.8,type:'f32'},uTeam:{value:this.uniforms.uniforms.uTeam,type:'vec3<f32>'},
        uAttack:{value:this.uniforms.uniforms.uAttack,type:'f32'},
      });
      const shader=Shader.from({gl:{vertex:VERT,fragment:FRAG,name:'selected-unit-outline'},resources:{figureUniforms:uniforms}});
      // The world-to-screen projection flips the winding: back culling retains the far hull.
      const state=new State();state.depthTest=true;state.depthMask=false;state.cullMode='back';
      const mesh=new Mesh({geometry:this.model.geometry,shader,state});
      mesh.on('destroyed',()=>shader.destroy());
      mesh.position.copyFrom(this.mesh.position);
      mesh.scale.copyFrom(this.mesh.scale);mesh.rotation=this.mesh.rotation;
      parent.addChild(mesh);this.outline={mesh,uniforms};
    }
    if(this.outline) this.outline.mesh.visible=selected;
  }
  setQuality(quality: number): void { this.uniforms.uniforms.uQuality=quality; this.uniforms.update(); }
  pose(action: FigureAction, phase: number, facing: number, weight = 1): void {
    if (this.action === action && this.phase === phase && this.yaw === facing && this.weight === weight) return;
    this.phase = phase; this.action = action; this.yaw = facing; this.weight = weight;
    sampleFigureRig(this.model.rig, action, phase, this.palette, weight);
    this.uniforms.uniforms.uYaw = facing * Math.PI / 3;
    this.uniforms.uniforms.uBreath = action === 'idle' && this.model.breathing ? Math.sin(phase * Math.PI * 2) * 0.015 : 0;
    this.uniforms.uniforms.uAttack=action==='attack'&&weight>0?Math.max(0,Math.min(1,phase)):-1;
    if(this.effects) this.effects.visible=action==='attack'&&weight>0;
    this.uniforms.update();
    if(this.outline) {
      this.outline.uniforms.uniforms.uYaw=this.uniforms.uniforms.uYaw;
      this.outline.uniforms.uniforms.uBreath=this.uniforms.uniforms.uBreath;
      this.outline.uniforms.uniforms.uAttack=this.uniforms.uniforms.uAttack;
      this.outline.uniforms.update();
    }
  }
}

/** Model ownership follows map tokens, so changing appearance/map releases all GPU buffers. */
export class LiveUnitFigures {
  private readonly models = new Map<string, Model>();
  private readonly actors = new Set<LiveFigure>();
  private quality = 2;
  setQuality(quality: number): void {
    this.quality=quality; for(const actor of this.actors) actor.setQuality(quality);
  }
  create(figure: Figure, color: number, facing: number): LiveFigure {
    let model = this.models.get(figure.key);
    if (!model) {
      model = track('Compile live unit rig', () => {
        const rig = rigFigure(figure);
        const buffer = new Buffer({ data: rig.data, usage: BufferUsage.VERTEX | BufferUsage.STATIC });
        const stride = VERTEX_FLOATS * 4;
        const geometry = new Geometry({ attributes: {
          aPosition: { buffer, format: 'float32x3', stride, offset: 0 },
          aColor: { buffer, format: 'float32x3', stride, offset: 12 },
          aTeam: { buffer, format: 'float32', stride, offset: 24 },
          aNormal: { buffer, format: 'float32x3', stride, offset: 28 },
          aMaterial: { buffer, format: 'float32', stride, offset: 40 },
          aBone: { buffer: rig.bones, format: 'float32' },
          aBlendBone: { buffer: rig.blendBones, format: 'float32x2' },
          aAmmunition:{buffer:rig.ammunition,format:'float32'},
        } });
        return { rig, geometry, effects:gunfireGeometry(rig),scale: figure.shadow === 6 ? 1.55 : 1.3, breathing: figure.shadow === 6, users: 0 };
      });
      this.models.set(figure.key, model);
    }
    model.users++;
    const actor=new LiveFigure(model, color, facing, () => { model.users--; this.actors.delete(actor); },this.quality);
    this.actors.add(actor); return actor;
  }
  retain(): void {
    for (const [key, model] of this.models) if (model.users === 0) {
      model.geometry.destroy(true);
      model.effects?.destroy(true);
      this.models.delete(key);
    }
  }
  destroy(): void {
    for (const model of this.models.values()) {model.geometry.destroy(true);model.effects?.destroy(true);}
    this.models.clear();
  }
}
