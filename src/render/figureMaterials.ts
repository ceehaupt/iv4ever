/** Shared close-up material response. Derivative filtering fades fine detail before it aliases at map scale. */
export const FIGURE_MATERIAL_GLSL = `
float figureRoughness(float material) {
  return material == 6.0 ? 0.16 : material == 4.0 ? 0.3 : material == 5.0 ? 0.38
    : material == 7.0 ? 0.46 : material == 10.0 ? 0.48 : material == 1.0 ? 0.61 : material == 2.0 ? 0.7 : 0.89;
}
vec3 figureSurfaceNormal(vec3 p, vec3 n, float material, float quality) {
  float pixel = max(length(dFdx(p)),length(dFdy(p)));
  float detail = (1.0-smoothstep(0.06,0.4,pixel))*step(0.5,quality);
  if(detail<0.001) return n;
  vec3 gradient = vec3(0.0);
  if(material == 0.0) gradient = vec3(cos(p.x*39.0)*0.055,cos(p.y*44.0)*0.045,cos(p.z*39.0)*0.055);
  if(material == 2.0) gradient = vec3(cos(p.x*27.0+p.z*19.0),sin(p.y*31.0),cos(p.z*29.0))*0.075;
  if(material == 4.0 || material == 5.0) gradient = vec3(cos(p.y*28.0+p.z*3.0)*0.02,0.0,sin(p.x*36.0)*0.035);
  if(material == 3.0) gradient=vec3(cos(p.x*2.0+sin(p.y*0.7)+p.z*16.0)*0.05,0.01,0.04);
  if(material == 8.0) gradient=vec3(sin(p.y*14.0+p.x*3.0)*0.08,cos(p.z*19.0+p.x)*0.035,0.02);
  if(material == 9.0) gradient=vec3(sin(p.x*7.0+sin(p.y*3.0))*0.14,cos(p.y*8.0+p.z*2.0)*0.12,sin(p.z*9.0)*0.1);
  return normalize(n-(gradient-n*dot(n,gradient))*detail);
}
float figurePatina(vec3 p, float material, float quality) {
  if(quality<0.5) return 1.0;
  float pixel=max(length(dFdx(p)),length(dFdy(p)));
  float fade=1.0-smoothstep(0.06,0.35,pixel);
  if(material==2.0) return 0.94+0.06*sin(p.x*13.0+sin(p.y*17.0))*sin(p.z*19.0)*fade;
  if(material==4.0 || material==5.0) return 0.96+0.04*sin(p.x*17.0+p.y*11.0+sin(p.z*23.0))*fade;
  if(material==0.0) return 0.94+0.06*sin(p.y*5.0+sin(p.z*3.0))*sin(p.x*4.0)*fade;
  if(material==8.0) return 0.94+0.06*sin(p.y*12.0+p.x*2.0+sin(p.z*3.0))*fade;
  if(material==9.0) return 0.89+0.11*sin(p.y*7.0+sin(p.z*4.0))*sin(p.x*6.0+sin(p.y*2.0))*fade;
  if(material==10.0) return 0.97+0.03*sin(p.x*2.0+p.y*7.0)*fade;
  return 1.0;
}
`;
