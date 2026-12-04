import { expect, test } from '@playwright/test';

test('fighter and bomber propellers visibly spin through idle and attack without replacing geometry',async({page})=>{
  await page.route('**/figure-preview',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"></body>'}));
  await page.goto('/figure-preview');
  const result=await page.evaluate(async()=>{
    const livePath='/src/render/liveUnitFigures.ts',figuresPath='/src/render/unitFigures.ts';
    const source=await(await fetch(livePath)).text(),pixiPath=source.match(/from ["']([^"']*pixi[^"']*)["']/)![1];
    const {Application}=await import(pixiPath),{LiveUnitFigures}=await import(livePath),{unitFigure}=await import(figuresPath);
    const app=new Application();await app.init({width:640,height:360,resolution:1,autoStart:false,antialias:false,preference:'webgl',background:0x101827});
    document.body.append(app.canvas);const models=new LiveUnitFigures();
    const actors=['fighter','bomber'].map((key,i)=>{
      const source=unitFigure(key);
      const figure={...source,key:`${source.key}:rotor-study`,parts:source.parts.filter((p:any)=>p.joint?.kind==='propeller')};
      const actor=models.create(figure,0x4482ee,1);actor.mesh.position.set(i*320+160,240);actor.mesh.scale.set(6);app.stage.addChild(actor.mesh);return actor;
    });
    const geometry=actors.map(actor=>actor.mesh.geometry),gl=app.renderer.gl as WebGL2RenderingContext;
    const read=(action:string,phase:number,weight=1)=>{
      for(const actor of actors)actor.pose(action,phase,1,weight);
      app.renderer.render(app.stage);const data=new Uint8Array(640*360*4);gl.readPixels(0,0,640,360,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;
    };
    const changed=(a:Uint8Array,b:Uint8Array)=>{
      const count=[0,0];for(let y=0;y<360;y++)for(let x=0;x<640;x++){
        const i=(y*640+x)*4;
        if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>35)count[Math.floor(x/320)]++;
      }return count;
    };
    const idle=changed(read('idle',0.301),read('idle',0.309));
    const attack=changed(read('attack',0.301),read('attack',0.309));
    const frozen=changed(read('attack',0.301,0),read('attack',0.309,0));
    const shared=actors.every((actor,i)=>actor.mesh.geometry===geometry[i]);
    app.destroy(true,{children:true});models.destroy();return{idle,attack,frozen,shared};
  });
  for(const pixels of [...result.idle,...result.attack])expect(pixels,JSON.stringify(result)).toBeGreaterThan(20);
  expect(result.frozen).toEqual([0,0]);expect(result.shared).toBe(true);
});

test('arrows and bolts leave an aimed weapon, fly independently and disappear before recovery',async({page})=>{
  await page.route('**/figure-preview',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"></body>'}));
  await page.goto('/figure-preview');
  const result=await page.evaluate(async()=>{
    const livePath='/src/render/liveUnitFigures.ts',figuresPath='/src/render/unitFigures.ts';
    const source=await(await fetch(livePath)).text(),pixiPath=source.match(/from ["']([^"']*pixi[^"']*)["']/)![1];
    const {Application}=await import(pixiPath),{LiveUnitFigures}=await import(livePath),{unitFigure}=await import(figuresPath);
    const app=new Application();await app.init({width:1000,height:360,resolution:1,autoStart:false,antialias:false,preference:'webgl',background:0x101827});
    document.body.append(app.canvas);const models=new LiveUnitFigures();
    const actors=['archer','crossbowman'].map((key,i)=>{
      const actor=models.create(unitFigure(key,{people:'Romans'}),0x4482ee,0);
      actor.mesh.position.set(i*500+100,280);actor.mesh.scale.set(3.2);app.stage.addChild(actor.mesh);return actor;
    });
    const effects=app.stage.children.filter((c:any)=>c.label==='unitGunfire');
    const geometry=effects.map((e:any)=>e.geometry),gl=app.renderer.gl as WebGL2RenderingContext;
    const read=(enabled:boolean)=>{
      for(const effect of effects)effect.visible=enabled;
      app.renderer.render(app.stage);const data=new Uint8Array(1000*360*4);gl.readPixels(0,0,1000,360,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;
    };
    const shot=(phase:number)=>{
      for(const actor of actors)actor.pose('attack',phase,0);
      const base=read(false),fired=read(true),count=[0,0],xsum=[0,0];
      for(let y=0;y<360;y++)for(let x=0;x<1000;x++){
        const i=(y*1000+x)*4,slot=Math.floor(x/500);
        if(Math.abs(fired[i]-base[i])+Math.abs(fired[i+1]-base[i+1])+Math.abs(fired[i+2]-base[i+2])>30){count[slot]++;xsum[slot]+=x-slot*500;}
      }
      return {count,x:xsum.map((x,i)=>count[i]?x/count[i]:0)};
    };
    const before=shot(0.25),release=shot(0.315),flight=shot(0.4),gone=shot(0.5);
    const shared=effects.every((effect:any,i:number)=>effect.geometry===geometry[i]);
    const ammo=actors.map(actor=>Array.from(actor.mesh.geometry.getBuffer('aAmmunition').data).some(v=>v===1));
    for(const actor of actors)actor.pose('idle',0,0);const hidden=effects.every(effect=>!effect.visible);
    app.destroy(true,{children:true});models.destroy();return{before,release,flight,gone,shared,ammo,hidden};
  });
  expect(result.before.count).toEqual([0,0]);expect(result.gone.count).toEqual([0,0]);
  for(let i=0;i<2;i++){
    expect(result.release.count[i],JSON.stringify(result)).toBeGreaterThan(8);
    expect(result.flight.count[i],JSON.stringify(result)).toBeGreaterThan(8);
    expect(result.flight.x[i]-result.release.x[i],JSON.stringify(result)).toBeGreaterThan(50);
  }
  expect(result.ammo).toEqual([true,true]);expect(result.shared&&result.hidden).toBe(true);
});

test('moving gun muzzles emit a flash and fading smoke only during an attack, with reusable GPU buffers',async({page})=>{
  await page.route('**/figure-preview',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"></body>'}));
  await page.goto('/figure-preview');
  const result=await page.evaluate(async()=>{
    const livePath='/src/render/liveUnitFigures.ts',figuresPath='/src/render/unitFigures.ts';
    const source=await(await fetch(livePath)).text(),pixiPath=source.match(/from ["']([^"']*pixi[^"']*)["']/)![1];
    const {Application}=await import(pixiPath),{LiveUnitFigures}=await import(livePath),{unitFigure}=await import(figuresPath);
    const app=new Application();await app.init({width:1000,height:360,resolution:1,autoStart:false,antialias:false,preference:'webgl',background:0x101827});
    document.body.append(app.canvas);const models=new LiveUnitFigures();
    const actors=['janissary','tank','flak','destroyer'].map((key,i)=>{
      const actor=models.create(unitFigure(key,{people:'Romans',era:5}),0x4482ee,0);
      actor.mesh.position.set(i*250+95,280);actor.mesh.scale.set(3.2);app.stage.addChild(actor.mesh);
      return actor;
    });
    const effects=app.stage.children.filter((c:any)=>c.label==='unitGunfire');
    const geometry=effects.map((e:any)=>e.geometry);
    const attached=effects.every((e:any,i:number)=>e.shader.resources.figureUniforms.uniforms.uBones===actors[i].palette);
    const gl=app.renderer.gl as WebGL2RenderingContext;
    const read=(withEffects:boolean)=>{
      for(const effect of effects) effect.visible=withEffects;
      app.renderer.render(app.stage);const data=new Uint8Array(1000*360*4);gl.readPixels(0,0,1000,360,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;
    };
    const compare=(phase:number)=>{
      for(const actor of actors) actor.pose('attack',phase,0);
      const base=read(false),fired=read(true),counts=[0,0,0,0];
      for(let y=0;y<360;y++) for(let x=0;x<1000;x++) {
        const i=(y*1000+x)*4;
        if(Math.abs(fired[i]-base[i])+Math.abs(fired[i+1]-base[i+1])+Math.abs(fired[i+2]-base[i+2])>8) counts[Math.floor(x/250)]++;
      }
      return counts;
    };
    const flash=compare(0.33),smoke=compare(0.6),finished=compare(1);
    for(const actor of actors) actor.pose('idle',0,0);
    const hidden=effects.every((effect:any)=>!effect.visible);
    const shared=effects.every((effect:any,i:number)=>effect.geometry===geometry[i]);
    const buffers=effects.map((effect:any)=>effect.geometry.getBuffer('aOrigin').data.length);
    app.destroy(true,{children:true});models.destroy();return{flash,smoke,finished,hidden,shared,attached,buffers};
  });
  expect(result.buffers).toHaveLength(4);
  for(const pixels of result.flash) expect(pixels,JSON.stringify(result)).toBeGreaterThan(10);
  for(const pixels of result.smoke) expect(pixels,JSON.stringify(result)).toBeGreaterThan(5);
  expect(result.finished).toEqual([0,0,0,0]);
  expect(result.hidden&&result.shared&&result.attached).toBe(true);
});

test('selection follows the unit with a ground ellipse and a thin light silhouette in every appearance',async({page})=>{
  await page.route('**/figure-preview',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"></body>'}));
  await page.goto('/figure-preview');
  const results=await page.evaluate(async()=>{
    const layerPath='/src/render/unitLayer.ts',iconsPath='/src/render/icons.ts';
    const source=await(await fetch(layerPath)).text(),pixiPath=source.match(/from ["']([^"']*pixi[^"']*)["']/)![1];
    const mapPath='/src/sim/map.ts',fixturesPath='/src/stories/fixtures.ts';
    const {Application}=await import(pixiPath),{UnitLayer,setAnimationSpeed,tokenPos}=await import(layerPath);
    const {createUnitAtlas}=await import(iconsPath),{createMap}=await import(mapPath),{unitView}=await import(fixturesPath);
    const app=new Application();await app.init({width:320,height:320,resolution:1,autoStart:false,antialias:false,preference:'webgl',background:0x101827});
    document.body.append(app.canvas);const map=createMap(8,8,1),point=tokenPos(map,18);
    const layer=new UnitLayer(createUnitAtlas());layer.setMap(map,[0]);
    for(const part of [layer.root,layer.top]) {part.scale.set(4);part.position.set(160-point.x*4,220-point.y*4);}
    layer.setZoom(4);app.stage.addChild(layer.root,layer.top);setAnimationSpeed('off');
    const gl=app.renderer.gl as WebGL2RenderingContext;
    const read=()=>{app.renderer.render(app.stage);const data=new Uint8Array(320*320*4);gl.readPixels(0,0,320,320,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;};
    const results=[];
    for(const style of ['badge','lowpoly','detailed']) {
      layer.setSelected(-1);layer.setStyle(style);layer.setUnits([unitView('spearman',{id:1,tile:18,owner:1})],0,[],0);
      const unselectedBelow=layer.root.children[0].children.length===1&&layer.top.children[0].children.length===0;
      const before=read();layer.setSelected(1);const after=read();
      // Selected unit moves above the city names (own layer), nothing stays behind.
      const onTop=unselectedBelow&&layer.top.children[0].children.length===1&&layer.root.children[0].children.length===0;
      const token=layer.top.children[0].children[0],ring=token.children[0].children[0];
      const bounds=ring.getLocalBounds();let outline=0,body=0,unchanged=0;
      for(let y=80;y<300;y++) for(let x=70;x<250;x++) {
        const i=(y*320+x)*4;
        if(after[i]>90 && after[i+1]>110 && after[i+2]>130 && after[i]-before[i]>35) outline++;
        const interior=[-4,4,-1280,1280].every(offset=>before[i+offset]>55);
        if(interior && before[i]>60 && before[i+1]>45 && before[i+2]>30) {
          body++;if(Math.abs(after[i]-before[i])+Math.abs(after[i+1]-before[i+1])+Math.abs(after[i+2]-before[i+2])<8) unchanged++;
        }
      }
      const attached=ring.parent.parent===token;
      setAnimationSpeed('normal');layer.setUnits([unitView('spearman',{id:1,tile:19,owner:1})],0,[{unit:1,steps:[18,19]}],0);
      layer.tick(100);layer.tick(200);const moving=layer.top.children[0].children[0];
      const ringMoves=moving.children[0].children[0].parent.parent===moving && moving.x!==point.x;
      layer.setSelected(-1);
      const cleared=!moving.children[0].children[0].visible && (style!=='detailed'||!moving.children[0].children.find((c:any)=>c.shader).visible);
      results.push({style,ratio:bounds.height/bounds.width,outline,body,unchanged,attached,ringMoves,cleared,onTop});
      layer.tick(10000);setAnimationSpeed('off');
    }
    layer.destroy();app.destroy(true);setAnimationSpeed('normal');return results;
  });
  for(const result of results) {
    expect(result.ratio,JSON.stringify(result)).toBeGreaterThan(0.6);expect(result.ratio).toBeLessThan(0.65);
    expect(result.outline,JSON.stringify(result)).toBeGreaterThan(15);
    expect(result.unchanged/result.body,JSON.stringify(result)).toBeGreaterThan(0.8);
    expect(result.attached&&result.ringMoves&&result.cleared&&result.onTop,JSON.stringify(result)).toBe(true);
  }
});

test('a selected working unit animates its tool while planted and stops when the job or animation is disabled', async ({ page }) => {
  await page.route('**/figure-preview',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
  await page.goto('/figure-preview');
  const result=await page.evaluate(async()=>{
    const layerPath='/src/render/unitLayer.ts',iconsPath='/src/render/icons.ts',mapPath='/src/sim/map.ts';
    const fixturesPath='/src/stories/fixtures.ts',gamePath='/src/sim/game.ts';
    const {UnitLayer,setAnimationSpeed}=await import(layerPath),{createUnitAtlas}=await import(iconsPath);
    const {createMap}=await import(mapPath),{unitView}=await import(fixturesPath),{Orders}=await import(gamePath);
    setAnimationSpeed('normal');
    const layer=new UnitLayer(createUnitAtlas()); layer.setMap(createMap(8,8,1),[0]); layer.setStyle('detailed');
    const worker=unitView('worker',{id:1,tile:9,orders:Orders.Work,job:{kind:'mine',progress:0,turns:3}});
    layer.setUnits([worker],0,[],0); layer.setSelected(1);
    // Selected: drawn in the layer above the city names.
    const mesh=()=>layer.top.children[0].children[0].children[1];
    const palette=()=>Array.from(mesh().shader.resources.figureUniforms.uniforms.uBones as Float32Array).join(',');
    const foot=()=>{
      const bone=mesh().geometry.getBuffer('aBone').data[0];
      return Array.from(mesh().shader.resources.figureUniforms.uniforms.uBones.slice(bone*16,bone*16+16)).join(',');
    };
    layer.tick(0);const first=palette(),planted=foot();layer.tick(1200);
    const working=palette()!==first, feetStay=foot()===planted,doesNotBlock=!layer.animating;
    const standing={...worker,orders:Orders.None,job:null};layer.setUnits([standing],0,[],1300);layer.setSelected(-1);
    const jobStopped=!layer.needsTick;
    layer.setUnits([worker],0,[],1400);layer.setSelected(1);layer.tick(1700);
    setAnimationSpeed('off');layer.tick(1800);const frozen=palette();layer.tick(2400);
    const off=!layer.needsTick&&palette()===frozen;
    layer.destroy();setAnimationSpeed('normal');return{working,feetStay,doesNotBlock,jobStopped,off};
  });
  expect(result).toEqual({working:true,feetStay:true,doesNotBlock:true,jobStopped:true,off:true});
});

for (const highlight of ['hovered', 'selected'] as const) {
  test(`units occlude ${highlight} hex outlines in every appearance and map view`, async ({ page }) => {
    await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"><div id="game" style="width:640px;height:480px"></div></body>' }));
    await page.goto('/figure-preview');
    const results = await page.evaluate(async (highlight) => {
      const rendererPath = '/src/render/renderer.ts', layerPath = '/src/render/unitLayer.ts';
      const mapPath = '/src/sim/map.ts', terrainPath = '/src/sim/rules/terrain.ts', fixturesPath = '/src/stories/fixtures.ts';
      const { GameRenderer } = await import(rendererPath);
      const { setAnimationSpeed } = await import(layerPath);
      const { createMap } = await import(mapPath);
      const { Terrain } = await import(terrainPath);
      const { unitView } = await import(fixturesPath);
      setAnimationSpeed('off');
      const renderer = new GameRenderer(document.querySelector('#game')!, { onHover() {}, onClick() {}, onRightClick() {}, onFrame() {} });
      await renderer.init(); renderer.setQuality('low');
      const map = createMap(8, 8, 1); map.terrain.fill(Terrain.Grassland);
      const results = [];
      for (const detailed of [false, true]) {
        renderer.setDetailed(detailed); renderer.setMap(map); renderer.setFog(new Uint8Array(64).fill(2));
        for (const appearance of ['badge', 'lowpoly', 'detailed']) {
          renderer.setUnitStyle(appearance); renderer.setUnitCultures(new Map([[0, { people: 'Romans' }]]));
          renderer.setUnits([unitView('worker', { tile: 26 })], 0, []);
          renderer.camera.zoom = 3; renderer.centerOnTile(26); renderer.applyCamera();
          const gl = renderer.app.renderer.gl as WebGL2RenderingContext;
          const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
          const read = (tile: number, units: boolean) => {
            renderer.units.root.visible = units;
            renderer.setHover(highlight === 'hovered' ? tile : -1);
            renderer.setSelectedTile(highlight === 'selected' ? tile : -1);
            renderer.drawOverlay();
            renderer.app.renderer.render(renderer.app.stage);
            const bytes = new Uint8Array(width * height * 4);
            gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes); return bytes;
          };
          const ground = read(-1, false), highlightedGround = read(18, false);
          const unit = read(-1, true), highlightedUnit = read(18, true);
          let overlap = 0, occluded = 0, visibleOutline = 0;
          // The northwestern hex's front edge crosses this worker's body, away from its translucent ground spot.
          for (let y = Math.floor(height * 0.6); y < Math.floor(height * 0.75); y++) {
            for (let x = Math.floor(width * 0.47); x < Math.floor(width * 0.53); x++) {
              const at = (y * width + x) * 4;
              const delta = (a: Uint8Array, b: Uint8Array) => Math.abs(a[at] - b[at]) + Math.abs(a[at + 1] - b[at + 1]) + Math.abs(a[at + 2] - b[at + 2]);
              if (delta(highlightedGround, ground) < 60) continue;
              if (delta(unit, ground) > 80) { overlap++; if (delta(unit, highlightedUnit) < 5) occluded++; }
              else if (delta(highlightedUnit, unit) > 60) visibleOutline++;
            }
          }
          results.push({ detailed, appearance, overlap, occluded, visibleOutline });
        }
      }
      renderer.destroy(); return results;
    }, highlight);
    for (const result of results) {
      expect(result.occluded, JSON.stringify(result)).toBeGreaterThan(3);
      expect(result.occluded / result.overlap, JSON.stringify(result)).toBeGreaterThan(0.65);
      expect(result.visibleOutline, JSON.stringify(result)).toBeGreaterThan(3);
    }
  });
}

test('workers stop individually on arrival while longer or queued moves continue, in every wrap copy', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const results = await page.evaluate(async () => {
    const layerPath = '/src/render/unitLayer.ts', iconsPath = '/src/render/icons.ts';
    const mapPath = '/src/sim/map.ts', fixturesPath = '/src/stories/fixtures.ts';
    const { UnitLayer, setAnimationSpeed, tokenPos } = await import(layerPath);
    const { createUnitAtlas } = await import(iconsPath);
    const { createMap } = await import(mapPath);
    const { unitView } = await import(fixturesPath);
    const results = [];
    for (const sequential of [false, true]) {
      setAnimationSpeed('normal');
      const layer = new UnitLayer(createUnitAtlas());
      const map = createMap(8, 8, 1);
      layer.setMap(map, [0, 500]); layer.setStyle('detailed');
      const worker = unitView('worker', { id: 1, owner: 0, tile: 10 });
      const other = unitView('worker', { id: 2, owner: 0, tile: 20 });
      const short = { unit: 1, steps: [9, 10] }, long = { unit: 2, steps: [17, 18, 19, 20] };
      const oneStep = layer.setUnits([worker], 0, [short], 0);
      const duration = layer.setUnits([worker, other], 0, [short, long], 0, sequential);
      layer.setSelected(1);
      layer.tick(10_000); layer.tick(10_000 + oneStep + 1);
      const othersContinue = layer.animating;
      const point = tokenPos(map, worker.tile);
      const feet = () => layer.top.children.map((copy: any) => {
        const token = copy.children.find((t: any) => Math.abs(t.x - point.x) < 0.001 && Math.abs(t.y - point.y) < 0.001);
        if (!token) throw new Error('Arrived worker missing');
        const mesh = token.children[1], bone = mesh.geometry.getBuffer('aBone').data[0];
        return Array.from(mesh.shader.resources.figureUniforms.uniforms.uBones.slice(bone * 16, bone * 16 + 16)).join(',');
      });
      const arrived = feet(); layer.tick(10_000 + oneStep + 400); const standing = feet();
      layer.tick(10_000 + duration + 1);
      results.push({ sequential, othersContinue, arrived, standing, finished: !layer.animating });
      layer.destroy();
    }
    return results;
  });
  for (const result of results) {
    expect(result.othersContinue).toBe(true);
    expect(result.arrived).toHaveLength(2);
    expect(result.arrived).toEqual(result.standing);
    expect(result.arrived.every((bone: string) => bone === '1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1')).toBe(true);
    expect(result.finished).toBe(true);
  }
});

test('walking across either world seam follows the adjacent hex and stops at the canonical destination', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const result = await page.evaluate(async () => {
    const layerPath = '/src/render/unitLayer.ts', iconsPath = '/src/render/icons.ts';
    const mapPath = '/src/sim/map.ts', fixturesPath = '/src/stories/fixtures.ts';
    const { UnitLayer, setAnimationSpeed, tokenPos } = await import(layerPath);
    const { createUnitAtlas } = await import(iconsPath);
    const { createMap } = await import(mapPath);
    const { unitView } = await import(fixturesPath);
    setAnimationSpeed('normal');
    const map = createMap(8, 8, 1, true), layer = new UnitLayer(createUnitAtlas());
    layer.setMap(map, [0]); layer.setStyle('detailed');
    const results = [];
    for (const [from, to] of [[15, 8], [8, 15]]) {
      const duration = layer.setUnits([unitView('worker', { id: 1, tile: to })], 0, [{ unit: 1, steps: [from, to] }], 0);
      layer.tick(0); const start = layer.root.children[0].children[0].x;
      layer.tick(duration / 2); const middle = layer.root.children[0].children[0].x;
      layer.tick(duration + 1); const end = layer.root.children[0].children[0].x;
      results.push({ halfStep: Math.abs(middle - start), end, target: tokenPos(map, to).x, finished: !layer.animating });
    }
    layer.destroy(); return results;
  });
  for (const route of result) {
    expect(route.halfStep).toBeGreaterThan(10);
    expect(route.halfStep).toBeLessThan(35);
    expect(route.end).toBeCloseTo(route.target);
    expect(route.finished).toBe(true);
  }
});

test('live GPU figures visibly step and tint clothing while preserving equipment and skin', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const result = await page.evaluate(async () => {
    const livePath = '/src/render/liveUnitFigures.ts', figuresPath = '/src/render/unitFigures.ts';
    const source = await (await fetch(livePath)).text();
    const pixiPath = source.match(/from ["']([^"']*pixi[^"']*)["']/)![1];
    const { Application } = await import(pixiPath);
    const { LiveUnitFigures } = await import(livePath);
    const { unitFigure } = await import(figuresPath);
    const app = new Application();
    await app.init({ width: 320, height: 220, resolution: 1, antialias: false, background: 0x0a1020, preference: 'webgl', autoStart: false });
    document.body.append(app.canvas);
    const models = new LiveUnitFigures();
    const red = models.create(unitFigure('worker', { people: 'Romans' }), 0xe8453c, 1);
    const blue = models.create(unitFigure('worker', { people: 'Romans' }), 0x4482ee, 1);
    for (const [i, figure] of [red, blue].entries()) {
      figure.mesh.position.set(80 + i * 160, 200); figure.mesh.scale.set(4);
      app.stage.addChild(figure.mesh);
      figure.pose('move', 0.125, 1);
    }
    const gl = app.renderer.gl as WebGL2RenderingContext;
    const read = () => {
      app.renderer.render(app.stage);
      const data = new Uint8Array(320 * 220 * 4);
      gl.readPixels(0, 0, 320, 220, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    };
    const a = read();
    models.setQuality(0); const low = read(); models.setQuality(2);
    let qualityPixels = 0;
    for(let i=0;i<a.length;i+=4) if(Math.abs(a[i]-low[i])+Math.abs(a[i+1]-low[i+1])+Math.abs(a[i+2]-low[i+2])>4) qualityPixels++;
    let tinted = 0, neutral = 0;
    for (let y = 0; y < 220; y++) for (let x = 0; x < 160; x++) {
      const l = (y * 320 + x) * 4, r = l + 160 * 4;
      if (a[l] > a[l + 2] * 1.4 && a[r + 2] > a[r] * 1.4) tinted++;
      if (a[l] === a[r] && a[l + 1] === a[r + 1] && a[l + 2] === a[r + 2] && a[l] > 45) neutral++;
    }
    red.pose('move', 0.625, 1); blue.pose('move', 0.625, 1);
    const b = read();
    let steppingPixels = 0;
    // Feet and calves, with both actors standing at identical world coordinates in each render.
    for (let y = 10; y < 50; y++) for (let x = 40; x < 120; x++) {
      const at = (y * 320 + x) * 4;
      if (Math.abs(a[at] - b[at]) + Math.abs(a[at + 1] - b[at + 1]) + Math.abs(a[at + 2] - b[at + 2]) > 25) steppingPixels++;
    }
    const sharedGeometry = red.mesh.geometry === blue.mesh.geometry;
    const error = gl.getError();
    app.destroy(true, { children: true }); models.destroy();
    return { tinted, neutral, steppingPixels, qualityPixels, sharedGeometry, error };
  });
  expect(result.tinted).toBeGreaterThan(300);
  expect(result.tinted / (result.tinted + result.neutral)).toBeGreaterThan(0.15);
  expect(result.neutral).toBeGreaterThan(300);
  expect(result.steppingPixels).toBeGreaterThan(40);
  expect(result.qualityPixels).toBeGreaterThan(10);
  expect(result.sharedGeometry).toBe(true);
  expect(result.error).toBe(0);
});

test('the game paints continuous live walking, and portraits follow all three appearance settings', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /shader|webgl|gl_invalid|framebuffer/i.test(m.text())) errors.push(m.text()); });
  // Capture the real renderer instance even when Vite adds HMR query strings to imports.
  await page.route(/\/src\/render\/renderer\.ts(?:\?.*)?$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + `
const initForFigureTest = GameRenderer.prototype.init;
GameRenderer.prototype.init = async function (...args) {
  await initForFigureTest.apply(this, args);
  window.figureRenderer = this;
  window.figurePaints = [];
  const onFrameForFigureTest = this.events.onFrame;
  this.events.onFrame = () => {
    onFrameForFigureTest();
    const a = this.units.animations[0];
    if (!a) return;
    const token = a.tokens.find(t => t.visible), mesh = token?.children[1];
    if (!mesh?.shader?.resources.figureUniforms) return;
    window.figurePaints.push({time: performance.now(), x: token.x,
      bones: Array.from(mesh.shader.resources.figureUniforms.uniforms.uBones).join(',')});
  };
};
` });
  });
  await page.addInitScript(() => {
    localStorage.setItem('iv4ever.settings', JSON.stringify({ graphics: 'simple', unitStyle: 'detailed', animations: 'normal', tutorial: false, titleGlobeOff: true }));
    Math.random = () => 0.123456;
  });
  await page.goto('/?quickstart');
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 30_000 });
  await page.keyboard.press('Escape');
  for (let k = 0; k < 4; k++) {
    await page.keyboard.press('Tab');
    if (/Scout|Bandeirante/.test(await page.locator('#unitpanel').innerText())) break;
  }
  await page.keyboard.press('h');
  const box = (await page.locator('#game').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  for (const [dx, dy] of [[55, 0], [-55, 0], [27, 30], [-27, 30], [27, -30], [-27, -30]]) {
    await page.mouse.click(cx + dx, cy + dy, { button: 'right' });
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => (window as any).figurePaints.length > 0)) break;
  }
  const paints = await page.evaluate(() => (window as any).figurePaints as { time: number; x: number; bones: string }[]);
  // Verify visibly distinct painted poses, without imposing a headless GPU frame-rate requirement.
  expect(paints.length).toBeGreaterThanOrEqual(4);
  expect(new Set(paints.map((p) => p.bones)).size).toBeGreaterThanOrEqual(4);
  expect(new Set(paints.map((p) => p.x)).size).toBeGreaterThanOrEqual(4);
  expect(paints.at(-1)!.time - paints[0].time).toBeGreaterThan(500);
  // Existing settings flow applies immediately to the already-selected unit portrait.
  await page.keyboard.press('Tab');
  await expect(page.locator('#unitpanel')).toBeVisible();
  const detailedPortrait = await page.locator('#unitpanel .unit-portrait > img').first().getAttribute('src');
  await page.locator('#settingsbtn').click();
  await page.locator('#settings-tab-display').click();
  const select = page.locator('#settings-unitStyle');
  await select.selectOption('lowpoly');
  const classicPortrait = await page.locator('#unitpanel .unit-portrait > img').first().getAttribute('src');
  expect(classicPortrait).not.toBe(detailedPortrait);
  await select.selectOption('badge');
  const badgePortrait = await page.locator('#unitpanel .unit-portrait > img').first().getAttribute('src');
  expect(badgePortrait).not.toBe(classicPortrait);
  await select.selectOption('detailed');
  await expect(page.locator('#unitpanel .unit-portrait > img').first()).toHaveAttribute('src', detailedPortrait!);
  expect(errors).toEqual([]);
});

test('faction figures bake all facings and layered movement frames, with reusable textures', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const result = await page.evaluate(async () => {
    const atlasPath = '/src/render/figureAtlas.ts';
    const { FigureAtlas } = await import(atlasPath);
    const atlas = new FigureAtlas(4, () => {});
    const roman = atlas.get(4, { people: 'Romans' });
    const japanese = atlas.get(4, { people: 'Japanese' });
    const reusable = roman === atlas.get(4, { people: 'Romans', era: 5 });
    const movement = atlas.motion(4, { people: 'Romans' });
    const canvas = movement[0].base[0].source.resource as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const contents = movement.map((frame: any) => frame.base.map((texture: any) => {
      const { x, y, width, height } = texture.frame;
      const data = ctx.getImageData(x, y, width, height).data;
      let pixels = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 100) pixels++;
      return pixels;
    }));
    const hashes = movement.map((frame: any) => {
      const { x, y, width, height } = frame.base[1].frame;
      const bytes = ctx.getImageData(x, y, width, height).data;
      let hash = 0;
      for (const byte of bytes) hash = (Math.imul(hash, 31) + byte) | 0;
      return hash;
    });
    const maskRows = movement.map((frame: any) => frame.team[0].frame.y - frame.base[0].frame.y);
    const differentCultures = roman.base[0].source !== japanese.base[0].source;
    atlas.destroy();
    return { reusable, differentCultures, contents, distinctFrames: new Set(hashes).size,
      maskRows, destroyed: canvas.width === 0 || roman.base[0].destroyed };
  });
  expect(result.reusable).toBe(true);
  expect(result.differentCultures).toBe(true);
  expect(result.contents).toHaveLength(24);
  expect(result.contents.every((row: number[]) => row.length === 6 && row.every((n) => n > 100))).toBe(true);
  expect(result.distinctFrames).toBeGreaterThan(4);
  expect(new Set(result.maskRows).size).toBe(1);
  expect(result.maskRows[0]).toBeGreaterThan(0);
  expect(result.destroyed).toBe(true);
});

test('selected units breathe without blocking turns, attacks play once, and off stops every pose', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluate(async () => {
    const layerPath = '/src/render/unitLayer.ts', iconsPath = '/src/render/icons.ts';
    const mapPath = '/src/sim/map.ts', fixturesPath = '/src/stories/fixtures.ts';
    const { UnitLayer, setAnimationSpeed } = await import(layerPath);
    const { createUnitAtlas } = await import(iconsPath);
    const { createMap } = await import(mapPath);
    const { unitView } = await import(fixturesPath);
    setAnimationSpeed('normal');
    const layer = new UnitLayer(createUnitAtlas());
    layer.setMap(createMap(8, 8, 1), [0]);
    layer.setCultures(new Map([[0, { people: 'Romans', era: 0 }]]));
    layer.setStyle('detailed');
    const unit = unitView('spearman', { id: 1, owner: 0, tile: 9 });
    layer.setUnits([unit], 0, [], performance.now());
    layer.setSelected(1);
    (window as any).figureStudy = { layer, unit, setAnimationSpeed };
  });
  await expect.poll(() => page.evaluate(() => (window as any).figureStudy.layer.needsTick), { timeout: 15_000 }).toBe(true);
  const result = await page.evaluate(() => {
    const { layer, unit, setAnimationSpeed } = (window as any).figureStudy;
    const sprite = () => layer.top.children[0].children[0].children[1];
    layer.tick(0);
    const bones = () => Array.from(sprite().shader.resources.figureUniforms.uniforms.uBones as Float32Array).join(',');
    const first = bones();
    layer.tick(1200);
    const breathing = first !== bones();
    const doesNotBlock = !layer.animating;
    layer.noteCombat(9, 10);
    const setupStarted = performance.now();
    const duration = layer.setUnits([unit], 0, [], 100_000);
    const started = 100_000 + performance.now() - setupStarted;
    const attacking = layer.animating;
    layer.tick(started);
    layer.tick(started + duration * 0.6);
    const attackFrame = bones() !== first;
    layer.tick(started + duration + 100);
    const finished = !layer.animating;
    setAnimationSpeed('off');
    layer.tick(started + duration + 200);
    const allOff = !layer.needsTick;
    layer.noteCombat(9, 10);
    const offDuration = layer.setUnits([unit], 0, [], 200_000);
    layer.destroy();
    setAnimationSpeed('normal');
    return { breathing, doesNotBlock, attacking, attackFrame, finished, allOff, offDuration };
  });
  expect(result.breathing && result.doesNotBlock && result.attacking && result.finished && result.allOff).toBe(true);
  expect(result.attackFrame).toBe(true);
  expect(result.offDuration).toBe(0);
  expect(errors.filter((e) => /shader|webgl|gl_invalid|framebuffer/i.test(e))).toEqual([]);
});

test('live map movement changes bone transforms, respects fast/off, and can stop mid-move', async ({ page }) => {
  await page.route('**/figure-preview', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/figure-preview');
  const result = await page.evaluate(async () => {
    const layerPath = '/src/render/unitLayer.ts', iconsPath = '/src/render/icons.ts';
    const mapPath = '/src/sim/map.ts', fixturesPath = '/src/stories/fixtures.ts';
    const { UnitLayer, setAnimationSpeed } = await import(layerPath);
    const { createUnitAtlas } = await import(iconsPath);
    const { createMap } = await import(mapPath);
    const { unitView } = await import(fixturesPath);
    const layer = new UnitLayer(createUnitAtlas());
    layer.setMap(createMap(8, 8, 1), [0]);
    layer.setCultures(new Map([[0, { people: 'Japanese', era: 1 }]]));
    layer.setStyle('detailed');
    const unit = unitView('spearman', { id: 1, owner: 0, tile: 11 });
    const moves = [{ unit: 1, steps: [9, 10, 11] }];
    const now = 100_000;
    setAnimationSpeed('normal');
    const setupStarted = performance.now();
    const normal = layer.setUnits([unit], 0, moves, now);
    const started = now + performance.now() - setupStarted;
    const sprite = () => layer.root.children[0].children[0].children[1];
    layer.tick(started);
    layer.tick(started + 70);
    const frameA = Array.from(sprite().shader.resources.figureUniforms.uniforms.uBones as Float32Array).join(',');
    layer.tick(started + 140);
    const frameB = Array.from(sprite().shader.resources.figureUniforms.uniforms.uBones as Float32Array).join(',');
    const stillMoving = layer.animating;
    setAnimationSpeed('off');
    layer.tick(started + 141);
    const stopped = !layer.animating;
    const off = layer.setUnits([unit], 0, moves, now);
    setAnimationSpeed('fast');
    const fast = layer.setUnits([unit], 0, moves, now);
    layer.tick(now);
    layer.tick(now + fast + 1000);
    const completed = !layer.animating;
    setAnimationSpeed('normal');
    layer.setStyle('lowpoly');
    const classic = layer.setUnits([unit], 0, moves, now);
    layer.setStyle('badge');
    layer.noteCombat(9, 10, 1);
    const badgeAttack = layer.setUnits([unit], 0, [], now);
    layer.destroy();
    setAnimationSpeed('normal');
    return { normal, fast, off, classic, badgeAttack, frameA, frameB, stillMoving, stopped, completed };
  });
  expect(result.normal).toBeGreaterThan(result.fast);
  expect(result.fast).toBeGreaterThan(0);
  expect(result.off).toBe(0);
  expect(result.classic).toBe(280);
  expect(result.badgeAttack).toBe(0);
  expect(result.frameA).not.toBe(result.frameB);
  expect(result.stillMoving && result.stopped && result.completed).toBe(true);
});
