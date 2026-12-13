import { sitePoint } from '../shared/roadside-sites.js?v=roadside-28';
import { STOREY_HEIGHT, modularStoreyHeights } from '../shared/modular-building.js?v=roadside-28';
import { randomAt } from '../shared/terrain.js?v=roadside-28';
import { condition, sizes } from './furniture.js?v=native-112-handling';

// The shared generator also marks rails, dividers, rubble and service
// fixtures as interior. Only replace its solid basic furnishings.
export function basicFitting(part, building) {
  if (building.uses?.length && part.y - building.y - part.height/2 < STOREY_HEIGHT - .01) return false;
  return part.interior && part.visible && part.solid &&
    ['furniture','trim','foundation'].includes(part.finish);
}

export function roomFurniture({ site, building: b, center = sitePoint(site, b.along, b.depth) }) {
  const { width: w, length: d, type } = b;
  const levels = modularStoreyHeights(type,b.storeys).length;
  const salt = Math.round(center.x*17 + center.z*131) ^ Math.floor(b.detail*1e6);
  const result = [];
  for (let level=0;level<levels;level++) {
    if (!level && b.uses?.length) continue;
    const y = level*STOREY_HEIGHT;
    const occupied = [];
    const roll = index => randomAt(index,level,salt);
    const wear = condition(b,roll(0));
    const theme = Math.floor(roll(1)*10000);
    const reserve = (x,z,width,length) => occupied.push({x,z,width,length});
    if (levels > 1) reserve(2,3.55,2.6,6.8);
    if (!level) reserve(b.modular.door+1,1.4,1.6,2.8);
    if (b.modular.damaged && level === levels-1) reserve(w-2.2,d-1.5,1.75,1.65);

    // Quarter turns keep footprint tests exact. Put accessories on their
    // parent only if it fit. The parent alone participates in collision.
    function put(kind,x,z,turn=0,top=null) {
      const [a,height,c] = sizes[kind];
      const [width,length] = turn%2 ? [c,a] : [a,c];
      if (x-width/2 < .16 || x+width/2 > w-.16 || z-length/2 < .16 || z+length/2 > d-.16) return;
      if (occupied.some(p => Math.abs(p.x-x) < (p.width+width)/2+.048 &&
          Math.abs(p.z-z) < (p.length+length)/2+.048)) return;
      reserve(x,z,width,length);
      const yaw = turn*Math.PI/2;
      // Coordinate matching sets, but let a salvaged rug, radio or chair
      // arrive from a different household.
      const add = (kind,base,solid) => {
        const set = ['sink','counter','vanity'].includes(kind) ? 3 :
          ['rug','radio','armchair','suitcase','books'].includes(kind) ? kind.length + 1 : 0;
        result.push({kind,x,z,y:base,yaw,wear,seed:theme+set,solid});
      };
      add(kind,y,kind !== 'rug');
      if (top) add(top,y+height,false);
    }

    if (type === 'house') {
      const flip = roll(2) < .5;
      if (!level) {
        // Kitchen run along the back, using the far side of the landing.
        let x = 1;
        for (const kind of flip ? ['fridge','counter','sink','stove'] : ['stove','sink','counter','fridge']) {
          const width = sizes[kind][0];
          put(kind,x+width/2,d-.57,0,kind === 'counter' && roll(3)<.5 ? 'radio' : null);
          x += width+.09;
        }
        put('sofa',w-.72,3.22,1);
        put('coffeeTable',w-1.89,3.22,1,roll(4)<.6 ? 'books' : null);
        put('bookcase',w-1.38,.48,2);
        put('table',4.86,d-2.54,0,roll(5)<.6 ? 'dishes' : 'bottles');
        for (const side of [-1,1]) put('chair',4.86+side*.99,d-2.54,side);
        put('bin',.46,d-.57);
        if (levels === 1) {
          put('bed',1.28,1.44,2);
          put('nightstand',2.48,.62,2,'lamp');
          put('wardrobe',.59,3.83,-1);
        } else {
          put('dresser',w-.58,5.73,1,'television');
          if (roll(6)<.45) put('armchair',w-2.72,1.05,2);
          put('rug',w-3.14,3.22,1);
        }
        put('washer',w-.64,d-.59);
      } else {
        put('bed',w-1.92,1.48,2);
        put('nightstand',w-.65,.71,2,'lamp');
        put('wardrobe',4.48,.64,2);
        put('dresser',w-.56,3.93,1,'television');
        put('desk',4.23,3.24,2,'books');
        put('chair',4.23,4.04,0);
        put('rug',w-2.42,4.38);
        put('suitcase',w-.76,d-.55);
        put('tub',1.17,d-.62);
        put('toilet',2.53,d-.62);
        put('vanity',3.46,d-.58);
      }
    } else if (type === 'motel' || type === 'apartments') {
      for (const [i,left] of [6,11,16].entries()) {
        const right = i === 2 ? w-1 : left+5;
        reserve(left,d-2,.14,4);
        reserve(right,d-2,.14,4);
        const x = left + Math.min(1.6,(right-left)/2);
        put('bed',x,d-1.48);
        put('nightstand',x+1.17,d-.66,0,roll(12+i)<.65 ? 'lamp' : 'radio');
        put('dresser',right-.45,d-2.22,1,'television');
        if (type === 'apartments') {
          put('sink',left+.56,d-4.74,-1);
          put('fridge',left+.62,d-3.61,-1);
          put('sofa',right-.62,d-4.59,1);
        } else put('suitcase',left+.91,d-3.41);
      }
    } else if (type === 'church') {
      for (let z=3.2;z<d-3;z+=1.5) for (const side of [-1,1]) put('bench',b.modular.door+1+side*2.6,z,2);
      put('table',b.modular.door+1,d-1.54,0,'books');
    } else if (type === 'school') {
      for (let x=5;x<w-2;x+=2.4) for (const z of [d-4.5,d-2.6]) {
        put('desk',x,z,0,roll(Math.round(x*z))<.3 ? 'books' : null);
        put('chair',x,z-.73,2);
      }
      put('bookcase',w-.45,2,1);
    } else if (type === 'diner') {
      for (let x=2;x<w-4;x+=3.5) for (let z=3;z<d-1;z+=2.4) {
        put('table',x,z,0,roll(Math.round(x*z))<.55 ? 'dishes' : null);
        for (const side of [-1,1]) put('chair',x+side*.99,z,side);
      }
      for (const [i,kind] of ['fridge','stove','sink','counter'].entries()) put(kind,w-1.18-i*1.32,d-.65);
    } else if (type === 'warehouse' || type === 'works') {
      for (let x=2;x<w-2;x+=4.44) {
        put('rack',x,d-1.1);
        put(type === 'works' ? 'workbench' : 'crate',x,d-4,0,type === 'works' ? 'toolbox' : null);
        put('carton',x+1.52,d-1);
      }
    } else {
      put(level ? 'desk' : 'counter',w-2.1,3,0,level ? 'books' : 'radio');
      for (let x=2;x<w-1.2;x+=2.45) put('rack',x,d-.65);
      put('fridge',w-.69,d-2.22,1);
      put('crate',w-.76,d-3.39);
    }
  }
  return result;
}
