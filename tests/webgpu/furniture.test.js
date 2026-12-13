import test from 'node:test';
import assert from 'node:assert/strict';
import { sizes, condition, furnitureParts, wearLevels } from '../../web-root/webgpu-version/furniture.js';
import { roomFurniture, basicFitting } from '../../web-root/webgpu-version/room-furniture.js';
import { buildingInterior } from '../../web-root/webgpu-version/site-models.js';
import { furnishRuins } from '../../web-root/webgpu-version/highway-scenery.js';
import { BuildingInteriors } from '../../web-root/webgpu-version/building-interiors.js';
import { RECORD_WORDS, SURFACE } from '../../web-root/webgpu-version/prop-record.js';
import { OPEN_RECORDS_EACH } from '../../web-root/webgpu-version/prop-meshes.js';
import { roadsideModularParts } from '../../web-root/shared/roadside-sites.js';
import { STOREY_HEIGHT } from '../../web-root/shared/modular-building.js';
import { wastelandChunk } from '../../web-root/shared/wasteland.js';
import { createWorldDefinition } from '../../web-root/shared/world-definition.js';
import { tile } from '../../web-root/webgpu-version/tiles.js';

function model(kind, wear, seed = 5) {
  const parts = [];
  furnitureParts(kind,wear,seed,p => parts.push(p));
  return parts;
}

test('each furniture recipe has a stable silhouette in Simple at all three wear levels', () => {
  for (const kind of Object.keys(sizes)) for (const [age,wear] of wearLevels.entries()) {
    const parts = model(kind,wear);
    assert.deepEqual(parts, model(kind,wear));
    assert.ok(parts.some(p => !(p.furniture & 4)), kind);
    for (const p of parts) {
      assert.equal(p.furniture & 3,age);
      assert.ok(Object.values(p).every(Number.isFinite));
      assert.ok(p.width > 0 && p.height > 0 && p.length > 0 && p.y >= p.height/2-1e-6);
    }
  }
  assert.notDeepEqual(model('sofa','worn',0), model('sofa','worn',1));
  assert.ok(model('fridge','broken').length < model('fridge','worn').length);
  assert.notEqual(model('stove','new')[0].color,model('stove','worn')[0].color);
  assert.equal(condition({ ruin:true },0),'broken');
  assert.equal(condition({ modular:{ damaged:true } },0),'worn');
  assert.equal(condition({ poor:true },0),'worn');
  assert.equal(condition({ occupied:false },0),'worn');
  assert.equal(condition({ occupied:true },0),'new');
  assert.equal(condition({ occupied:true },.05),'worn');
});

function entry(width=9,length=9,storeys=2) {
  const site = {x:50,z:-10,backX:1,backZ:0,rightX:0,rightZ:-1,yaw:Math.PI/2};
  const building = {type:'house',along:0,depth:0,y:20,width,length,storeys,foundation:1,detail:.42,variant:1,
    modular:{style:'adobe',door:Math.floor(width/2)-1,approachY:-.2}};
  return {site,building,center:{x:50,z:-10}};
}

test('house variants leave stairs and entries clear and supported clutter sits on furniture', () => {
  for (const w of [8,9,10,11]) for (const d of [8,9,10]) for (const n of [1,2]) {
    const home = entry(w,d,n);
    const plan = roomFurniture(home);
    assert.deepEqual(plan,roomFurniture(home));
    for (const kind of ['bed','sofa','stove','sink','fridge','table','chair']) assert.ok(plan.some(p => p.kind === kind),kind);
    const rects = [];
    for (const item of plan) {
      const [a,h,c] = sizes[item.kind];
      if (!item.solid) {
        if (item.kind !== 'rug') assert.ok(rects.some(r => r.x === item.x && r.z === item.z && r.top === item.y));
        continue;
      }
      const {x,y,z} = item;
      const [dx,dz] = Math.abs(Math.sin(item.yaw)) > .5 ? [c/2,a/2] : [a/2,c/2];
      assert.ok(x-dx > 0 && z-dz > 0 && x+dx < w && z+dz < d);
      if (n>1) assert.ok(x-dx > 3.1 || z-dz > 6, item.kind);
      if (!y) assert.ok(Math.abs(x-Math.floor(w/2)) > dx+.75 || z-dz > 2.5);
      assert.ok(!rects.some(r => r.y===y && Math.abs(x-r.x)<dx+r.dx && Math.abs(z-r.z)<dz+r.dz));
      rects.push({x,y,z,dx,dz,top:y+h});
    }
  }
});

test('the rendered room and host use identical blockers, including on rotated sites', () => {
  const home = entry();
  const normal = buildingInterior(home);
  const host = buildingInterior(home,true);
  assert.deepEqual(normal.blockers,host.blockers);
  assert.equal(host.props.length,0);
  let simple=0, detail=0;
  for (let i=0;i<normal.props.length;i+=RECORD_WORDS) {
    if ((normal.props[i+8]&7)!==SURFACE.FURNITURE) continue;
    if (normal.props[i+9]&4) detail++; else simple++;
    assert.equal(normal.props[i+10]&63,63);
  }
  assert.ok(detail && simple);
  home.building.uses=['clinic'];
  assert.ok(roomFurniture(home).every(p=>p.y >= STOREY_HEIGHT));
  const parts = roadsideModularParts(home.building);
  assert.ok(parts.some(p=>p.finish==='linen'));
  assert.ok(parts.filter(p=>basicFitting(p,home.building)).every(p=>p.y>home.building.y+STOREY_HEIGHT));
});

test('a ruin gets broken furniture with one stable physical footprint', () => {
  const parts = wastelandChunk(createWorldDefinition(20261201),20261201,16,18);
  const start = parts.length;
  furnishRuins(parts,()=>({height:3}));
  const additions = parts.slice(start);
  assert.equal(additions.filter(p=>p.blockerOnly).length, parts.filter(p=>p.solid && p.style==='adobe' && p.width>2).length);
  assert.ok(additions.length>1);
  assert.ok(additions.filter(p=>!p.blockerOnly).every(p=>(p.furniture&3)===2 && !p.solid));
});

test('a large model can use the shared allocation with two buildings enabled', t => {
  const old = globalThis.Worker;
  globalThis.Worker = class { postMessage(m) { this.sent = m; } };
  t.after(()=>{globalThis.Worker=old;});
  const interiors = new BuildingInteriors(1,assert.fail);
  const tiles = [{ ...tile(0,0,64), footprints:[30,30,5,10] }];
  const update = () => interiors.update({x:30,y:1,z:30},tiles,{count:2,reach:14});
  update();
  const {id} = interiors.worker.sent;
  const props = new Float32Array((2*OPEN_RECORDS_EACH+1)*RECORD_WORDS);
  interiors.worker.onmessage({data:{type:'building',id,props,blockers:[]}});
  assert.ok(update());
  assert.equal(interiors.open.length,1);
});
