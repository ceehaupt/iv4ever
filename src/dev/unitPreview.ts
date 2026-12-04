/** Temporary, dev-server-only art review page. It is intentionally absent from Vite's production inputs. */
import './unitPreview.css';
import { Application, Container, Graphics } from 'pixi.js';
import { lang, LANGS, setLang, t, type Key } from '../i18n';
import { translateDom } from '../i18n/dom';
import { eraName, peopleName, unitName } from '../i18n/rules';
import { LiveUnitFigures, type LiveFigure } from '../render/liveUnitFigures';
import type { FigureAction } from '../render/figureMotion';
import { FIGURE_PEOPLES } from '../render/unitFigureStyle';
import { FIGURE_KEYS, unitFigure } from '../render/unitFigures';
import { TILT } from '../render/projection';
import { VERTEX_FLOATS } from '../render/figures3d';
import { ERAS } from '../sim/rules/eras';
import { UNIT_TYPES } from '../sim/rules/units';
import { escapeUi } from '../ui/gameChrome';

const query=new URLSearchParams(location.search);
if(query.get('lang')==='en'||query.get('lang')==='de') setLang(query.get('lang') as 'en'|'de',false);
const root=document.querySelector<HTMLDivElement>('#preview')!;
type PreviewLabel=Exclude<Extract<Key,`figurePreview.${string}`>,'figurePreview.count'>;
const text=(key:PreviewLabel)=>escapeUi(t(key));
const label=(id:string,key:PreviewLabel,control:string,extra='')=>`<label class="preview-field ${extra}" for="${id}"><span>${text(key)}</span>${control}</label>`;
const actions:FigureAction[]=['idle','move','attack','work'];
const options=(items:readonly string[],names:(index:number)=>string)=>items.map((value,i)=>`<option value="${escapeUi(value)}">${escapeUi(names(i))}</option>`).join('');

root.innerHTML=`
  <header class="preview-header">
    <div class="preview-heading"><h1>${text('figurePreview.title')}</h1><output id="count" aria-live="polite"></output></div>
    <p class="preview-subtitle">${text('figurePreview.subtitle')}</p>
    <div class="preview-controls">
      ${label('faction','figurePreview.faction',`<select id="faction">${options(FIGURE_PEOPLES,peopleName)}</select>`)}
      ${label('era','figurePreview.era',`<select id="era">${options(ERAS.map((_,i)=>String(i)),eraName)}</select>`)}
      ${label('action','figurePreview.action',`<select id="action"><option value="all">${text('figurePreview.all')}</option>${options(actions,i=>t(`figurePreview.${actions[i]}`))}</select>`)}
      ${label('search','figurePreview.search','<input id="search" type="search" autocomplete="off">','grow')}
      ${label('speed','figurePreview.speed','<select id="speed"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>')}
      <button id="play" class="ui-button primary" type="button"></button>
    </div>
    <div class="preview-timeline"><label for="cycle"><span>${text('figurePreview.cycle')}</span><input id="cycle" type="range" min="0" max="1000" value="0"><output id="phase">0%</output></label>
      <details id="options"><summary>${text('figurePreview.options')}</summary></details>
    </div>
    <div id="view-options" class="preview-options" hidden>
      ${label('size','figurePreview.size','<input id="size" type="range" min="1" max="7" step="0.1" value="3.6">')}
      ${label('angle','figurePreview.angle','<input id="angle" type="range" min="0" max="360" step="1" value="60">')}
      ${label('color','figurePreview.color','<input id="color" type="color" value="#4482ee">')}
      <label class="preview-toggle"><input id="rotate" type="checkbox">${text('figurePreview.rotate')}</label>
      <label class="preview-toggle"><input id="selection" type="checkbox" checked>${text('figurePreview.selection')}</label>
      ${label('language','figurePreview.language',`<select id="language">${options(LANGS.map(l=>l.id),i=>LANGS[i].name)}</select>`)}
    </div>
  </header>
  <main class="preview-gallery"><div id="rows"></div><p id="empty" class="preview-empty" hidden>${text('figurePreview.empty')}</p></main>`;
translateDom();
const input=(id:string)=>document.getElementById(id) as HTMLInputElement;
const select=(id:string)=>document.getElementById(id) as HTMLSelectElement;
const play=document.getElementById('play') as HTMLButtonElement;
const cycle=input('cycle'), phaseOutput=document.getElementById('phase')!;
select('language').value=lang();
select('faction').value=FIGURE_PEOPLES.includes(query.get('faction')??'')?query.get('faction')!:'Romans';
select('era').value=query.has('era') && ERAS[Number(query.get('era'))]?query.get('era')!:'0';
if(actions.includes(query.get('action') as FigureAction)) select('action').value=query.get('action')!;
input('search').value=query.get('search')??'';

interface Slot { element:HTMLDivElement; action:FigureAction; loading:HTMLElement; scene?:Container; actor?:LiveFigure; ring?:Graphics; visible:boolean }
interface Row { element:HTMLElement; key:string; slots:Slot[]; near:boolean; width:number; height:number }
const rows:Row[]=[], pending=new Set<Row>();
const models=new LiveUnitFigures(), app=new Application();
let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
let cyclePhase=0, rotation=0, previous=0, lastPaint=0, dirty=true, layoutDirty=true, frameId=0, disposed=false;
let resizeObserver:ResizeObserver;
let observer:IntersectionObserver;
const updatePlay=()=>{play.textContent=t(playing?'figurePreview.pause':'figurePreview.play');play.setAttribute('aria-pressed',String(playing));};
updatePlay();

function saveQuery():void {
  const params=new URLSearchParams({lang:lang(),faction:select('faction').value,era:select('era').value,action:select('action').value});
  if(input('search').value) params.set('search',input('search').value);
  history.replaceState(null,'',`${location.pathname}?${params}`);
}
function disposeRow(row:Row):void {
  pending.delete(row);
  for(const slot of row.slots) {
    slot.scene?.destroy({children:true});slot.scene=undefined;slot.actor=undefined;slot.ring=undefined;
    slot.loading.hidden=false;
  }
}
function requestRow(row:Row):void {
  if(row.near&&!row.element.hidden&&row.slots.some(s=>!s.element.hidden&&!s.actor)) pending.add(row);
}
function filter():void {
  const search=input('search').value.trim().toLocaleLowerCase(), action=select('action').value;
  let count=0;
  for(const row of rows) {
    let visibleSlots=0;
    for(const slot of row.slots) {slot.element.hidden=action!=='all'&&slot.action!==action;if(!slot.element.hidden) visibleSlots++;}
    row.element.hidden=visibleSlots===0||!row.element.querySelector('h2')!.textContent!.toLocaleLowerCase().includes(search);
    if(row.element.hidden) disposeRow(row);else {count++;requestRow(row);}
  }
  document.getElementById('count')!.textContent=t('figurePreview.count',{n:count,total:rows.length});
  document.getElementById('empty')!.hidden=count>0;
  models.retain();saveQuery();layoutDirty=true;dirty=true;wake();
}
function rebuild():void {
  for(const row of rows) {disposeRow(row);requestRow(row);}
  saveQuery();layoutDirty=true;dirty=true;wake();
}
function drawRing(slot:Slot):void {
  slot.ring!.clear().ellipse(0,0,18,18*TILT).fill({color:0x030911,alpha:0.35});
  if(input('selection').checked) slot.ring!.ellipse(0,0,18,18*TILT).stroke({color:0xffd54a,width:0.65});
}
function loadRow(row:Row):void {
  try {
    const color=parseInt(input('color').value.slice(1),16);
    const figure=unitFigure(row.key,{people:select('faction').value,era:Number(select('era').value)});
    for(const slot of row.slots) {
      if(slot.element.hidden||slot.actor) continue;
      const scene=new Container(), underlay=new Container(), ring=new Graphics();
      underlay.addChild(ring);scene.addChild(underlay);app.stage.addChild(scene);
      const actor=models.create(figure,color,Number(input('angle').value)/60);
      if(!row.slots.some(s=>s.actor)) {
        const vertices=actor.mesh.geometry.getBuffer('aPosition').data as Float32Array;
        let radius=0,height=0;
        for(let i=0;i<vertices.length;i+=VERTEX_FLOATS) {radius=Math.max(radius,Math.hypot(vertices[i],vertices[i+2]));height=Math.max(height,vertices[i+1]);}
        const scale=figure.shadow===6?1.55:1.3;row.width=radius*2*scale;row.height=height*scale;
      }
      scene.addChild(actor.mesh);actor.setSelected(input('selection').checked,underlay);
      slot.scene=scene;slot.actor=actor;slot.ring=ring;slot.loading.hidden=true;
      drawRing(slot);
    }
  } catch(error) {
    console.error(error);
    for(const slot of row.slots) if(!slot.actor) slot.loading.textContent=t('figurePreview.error');
  }
  layoutDirty=true;dirty=true;
}
function layout():void {
  layoutDirty=false;
  const top=Math.max(0,document.querySelector('.preview-header')!.getBoundingClientRect().bottom);
  for(const row of rows) for(const slot of row.slots) {
    if(!slot.scene) continue;
    const rect=slot.element.getBoundingClientRect();
    slot.visible=!row.element.hidden&&!slot.element.hidden&&rect.bottom>top&&rect.top<innerHeight;
    slot.scene.visible=slot.visible;
    if(slot.visible) {
      const scale=Math.min(Number(input('size').value),(rect.width-28)/Math.max(row.width,36),(rect.height-58)/(row.height+18*TILT));
      slot.scene.position.set(rect.left+rect.width/2,rect.bottom-18*TILT*scale-10);
      slot.scene.scale.set(scale);
    }
  }
  dirty=true;
}
/** Only visible rows have GPU actors; one new model is compiled per frame to keep the controls responsive. */
function frame(now:number):void {
  frameId=0;if(disposed||document.hidden) return;
  const delta=previous?Math.min(100,now-previous):0;previous=now;
  if(playing) {cyclePhase=(cyclePhase+delta/2400*Number(select('speed').value))%1;if(input('rotate').checked) rotation+=delta/12000*6;}
  const next=pending.values().next().value as Row|undefined;
  if(next) {pending.delete(next);if(next.near&&!next.element.hidden) loadRow(next);if(!pending.size) models.retain();}
  if(layoutDirty) layout();
  if((dirty||playing)&&(dirty||now-lastPaint>=1000/30)) {
    const facing=Number(input('angle').value)/60+rotation;
    for(const row of rows) for(const slot of row.slots) if(slot.visible&&slot.actor) slot.actor.pose(slot.action,cyclePhase,facing);
    app.renderer.render(app.stage);lastPaint=now;dirty=false;
    if(document.activeElement!==cycle) cycle.value=String(Math.round(cyclePhase*1000));
    phaseOutput.textContent=`${Math.round(cyclePhase*100)}%`;
  }
  if(playing||pending.size||dirty||layoutDirty) wake();
}
function wake():void {if(!frameId&&!disposed&&!document.hidden) frameId=requestAnimationFrame(frame);}

async function start():Promise<void> {
  await app.init({width:innerWidth,height:innerHeight,backgroundAlpha:0,resolution:Math.min(2,devicePixelRatio||1),
    autoDensity:true,antialias:true,autoStart:false,sharedTicker:false,preference:'webgl',
    eventFeatures:{move:false,globalMove:false,click:false,wheel:false}});
  app.canvas.className='preview-canvas';app.canvas.setAttribute('aria-hidden','true');document.body.append(app.canvas);
  app.stage.eventMode='none';
  const list=document.getElementById('rows')!;
  for(const key of FIGURE_KEYS) {
    const type=UNIT_TYPES.findIndex(u=>u.key===key), element=document.createElement('section');
    element.className='preview-row';element.dataset.unit=key;
    const heading=document.createElement('h2');heading.textContent=unitName(type);element.append(heading);
    const stages=document.createElement('div');stages.className='preview-stages';element.append(stages);
    const slots:Slot[]=actions.filter(action=>action!=='work'||/^(worker|terrace_builder)$/.test(key)).map(action=>{
      const element=document.createElement('div');element.className='preview-slot';element.dataset.action=action;
      const heading=document.createElement('h3');heading.textContent=t(`figurePreview.${action}`);
      const loading=document.createElement('span');loading.className='preview-loading';loading.textContent=t('figurePreview.loading');
      element.append(heading,loading);stages.append(element);return {element,action,loading,visible:false};
    });
    rows.push({element,key,slots,near:false,width:52,height:58});list.append(element);
  }
  const rowByElement=new Map(rows.map(row=>[row.element,row]));
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries) {
      const row=rowByElement.get(entry.target as HTMLElement)!;row.near=entry.isIntersecting;
      if(row.near) requestRow(row);else disposeRow(row);
    }
    models.retain();layoutDirty=true;dirty=true;wake();
  },{rootMargin:'200px'});
  for(const row of rows) observer.observe(row.element);
  resizeObserver=new ResizeObserver(()=>{layoutDirty=true;wake();});resizeObserver.observe(root);
  filter();
}

play.addEventListener('click',()=>{playing=!playing;previous=0;updatePlay();dirty=true;wake();});
cycle.addEventListener('input',()=>{playing=false;updatePlay();cyclePhase=Number(cycle.value)/1000;dirty=true;wake();});
input('search').addEventListener('input',filter);
select('action').addEventListener('change',filter);
for(const id of ['faction','era','color']) document.getElementById(id)!.addEventListener('change',rebuild);
for(const id of ['angle','size','rotate']) input(id).addEventListener('input',()=>{
  if(id==='angle') rotation=0;
  if(id==='size') document.documentElement.style.setProperty('--stage-height',`${Math.max(210,Number(input('size').value)*45+100)}px`);
  layoutDirty=true;dirty=true;wake();
});
input('selection').addEventListener('change',()=>{
  for(const row of rows) for(const slot of row.slots) if(slot.actor) {slot.actor.setSelected(input('selection').checked,slot.scene!.children[0] as Container);drawRing(slot);}
  dirty=true;wake();
});
document.getElementById('options')!.addEventListener('toggle',event=>{
  document.getElementById('view-options')!.hidden=!(event.currentTarget as HTMLDetailsElement).open;layoutDirty=true;wake();
});
select('language').addEventListener('change',()=>{saveQuery();const url=new URL(location.href);url.searchParams.set('lang',select('language').value);location.href=url.href;});
window.addEventListener('scroll',()=>{layoutDirty=true;wake();},{passive:true});
window.addEventListener('resize',()=>{app.renderer?.resize(innerWidth,innerHeight);layoutDirty=true;wake();});
document.addEventListener('visibilitychange',()=>{previous=0;dirty=true;wake();});
window.addEventListener('pagehide',()=>{
  disposed=true;cancelAnimationFrame(frameId);observer?.disconnect();resizeObserver?.disconnect();
  app.destroy(true,{children:true});models.destroy();
},{once:true});
void start().catch(error=>{console.error(error);document.getElementById('rows')!.textContent=t('figurePreview.error');});
