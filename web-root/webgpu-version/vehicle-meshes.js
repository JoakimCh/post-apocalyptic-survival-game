import { FORM } from './actor-meshes.js?v=native-104-fastback';
import { paletteColor } from './prop-record.js?v=native-104-fastback';
import { WHEEL_RADIUS, WHEEL_LAYOUT } from '../shared/car-physics.js?v=roadside-27';

// Model metres, nose at -z. Each face carries either a palette colour or
// the driver's paint (-1), and a small sky reflection on polished surfaces.
const paint = -1, black = 0x141517, trim = 0x29292b, rubber = 0x252324;
const glass = 0x09131b, steel = 0x858787, chrome = 0xbeb9a9, gold = 0xc7a666;
export const VEHICLE_START = Object.keys(FORM).length;
const offsets = { shell: 0, door: 1, wheel: 2 };
export const vehicleForm = (part, detail) =>
  VEHICLE_START + (detail === 'low' ? 0 : 3) + offsets[part];

const minus = (a, b) => a.map((v, i) => v - b[i]);
const cross = ([x,y,z], [u,v,w]) => [y*w-z*v, z*u-x*w, x*v-y*u];
function unit(v) {
  const length = Math.hypot(...v);
  return v.map(x => x / length);
}
const up = [0,1,0], front = [0,0,-1], back = [0,0,1];
const sides = [-1, 1];

// Flat-shaded convex panels. The outward hint also handles mirrored panels.
function builder() {
  const vertices = [], indices = [];
  function face(color, outward, ...points) {
    const n = unit(cross(minus(points[1], points[0]), minus(points[2], points[0])));
    const sign = n.reduce((sum, v, i) => sum + v * outward[i], 0) < 0 ? -1 : 1;
    const sheen = color === paint ? 0.22 : color === steel || color === chrome ? 0.43 : 0;
    const start = vertices.length / 8;
    const pigment = color === paint ? paint : paletteColor(color);
    for (const p of points) vertices.push(...p, pigment, sign*n[0], sign*n[1], sign*n[2],
      color === glass ? .10 + .61 * (p[1] - .84) / .51 : sheen);
    for (let i = 2; i < points.length; i++) indices.push(start, start+i-1, start+i);
  }
  function box(color, x,y,z, w,h,d) {
    const point = (i,j,k) => [x+i*w/2, y+j*h/2, z+k*d/2];
    for (const s of sides) {
      face(color, [s,0,0], point(s,-1,-1), point(s,1,-1), point(s,1,1), point(s,-1,1));
      face(color, [0,s,0], point(-1,s,-1), point(1,s,-1), point(1,s,1), point(-1,s,1));
      face(color, [0,0,s], point(-1,-1,s), point(1,-1,s), point(1,1,s), point(-1,1,s));
    }
  }
  function tube(color, a, b, r, steps, cap = color) {
    const axis = unit(minus(b,a));
    const u = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? front : up));
    const v = cross(axis,u);
    const ring = p => Array.from({ length: steps }, (_, i) => {
      const t = 2*Math.PI*i/steps;
      return p.map((x,k) => x + r*(u[k]*Math.cos(t)+v[k]*Math.sin(t)));
    });
    const first = ring(a), last = ring(b);
    for (let i = 0; i < steps; i++) {
      const j = (i+1)%steps;
      face(color, minus(first[i],a), first[i], first[j], last[j], last[i]);
    }
    face(color, minus(a,b), ...first);
    face(cap, axis, ...last);
  }
  return { face, box, tube, vertices, indices };
}

// Cross sections along the bonnet, shoulder line and rising rear quarters.
// The lower edge runs around both suspension openings instead of through the tyres.
function body(mesh, detailed, driverDoor) {
  const { face, box, tube } = mesh;
  const sections = [
    // z, half width, shoulder, top
    [-2.19,.84,.49,.49], [-2.04,.91,.717,.717], [-1.988,.917,.738,.79], [-1.68,.947,.78,.849],
    [-1.33,.954,.79,.868], [-.86,.91,.751,.87], [-.59,.89,.736,.874],
    [.58,.897,.765,.904], [.87,.932,.787,.936], [1.33,.965,.823,.949],
    [1.74,.947,.81,.916], [2.095,.863,.74,.861],
  ];
  function section(z) {
    const i = Math.max(1, sections.findIndex(p => p[0] >= z));
    const a = sections[i-1], b = sections[i];
    return a.map((v,k) => v+(b[k]-v)*(z-a[0])/(b[0]-a[0]));
  }
  const cuts = sections.map(p => p[0]);
  const axles = [WHEEL_LAYOUT[0].z, WHEEL_LAYOUT[2].z];
  const steps = detailed ? 12 : 6;
  for (const axle of axles) for (let i = 0; i <= steps; i++) {
    cuts.push(axle + .434*Math.cos(i*Math.PI/steps));
  }
  const stations = [...new Set(cuts.map(z => +z.toFixed(5)))].sort((a,b) => a-b);
  for (const s of sides) {
    const out = [s,0,0];
    const profile = z => {
      const [,w,y,h] = section(z);
      const gap = Math.min(...axles.map(a => Math.abs(z-a)));
      const arch = gap <= .43401;
      const foot = arch ? .323 + .416*Math.sqrt(Math.max(0,1-(gap/.434)**2)) : .255 + Math.max(0,Math.abs(z)-1.7)*.3;
      const flat = z <= -2.04;
      return [[s*(w-(arch ? 0 : .076)),foot,z], [s*w,y,z], [s*(w-.11),flat ? h : h-.022,z], [s*.51,h,z], [0,flat ? h : h+.015,z]];
    };
    for (let i = 1; i < stations.length; i++) {
      const z0 = stations[i-1], z1 = stations[i];
      const door = s < 0 && z0 >= -.59 && z1 <= .58;
      const a = profile(z0), b = profile(z1);
      if (door === driverDoor) {
        face(paint,out,a[0],b[0],b[1],a[1]);
        face(paint,[s,1,0],a[1],b[1],b[2],a[2]);
      }
      if (driverDoor) continue;
      face(paint,up,a[2],b[2],b[3],a[3]);
      face(paint,up,a[3],b[3],b[4],a[4]);
      if (axles.some(z => Math.abs((z0+z1)/2-z) < .434)) {
        const lip = p => [p[0]+s*.03,p[1]+.041,p[2]];
        face(trim,out,a[0],b[0],lip(b[0]),lip(a[0]));
        face(black,[0,-1,0],a[0],b[0],[s*.62,b[0][1],z1],[s*.62,a[0][1],z0]);
        if (detailed) face(0x4a4540,up,lip(a[0]),lip(b[0]),[b[0][0],b[0][1]+.052,z1],[a[0][0],a[0][1]+.052,z0]);
      }
    }
    if ((s < 0) === driverDoor) {
      box(black,s*.89,.722,.427,.037,.053,.148);
      // Brass chevron just behind the front wheel.
      const badge = (y,z) => [s*(.86+(y-.525)*.164),y,z];
      face(gold,out,badge(.668,-.42),badge(.71,-.36),badge(.59,-.42),badge(.71,-.48));
      face(gold,out,badge(.57,-.42),badge(.61,-.375),badge(.525,-.42),badge(.61,-.465));
      if (detailed) box(steel,s*.91,.735,.427,.015,.016,.12);
    }
    if (driverDoor) continue;
    // Close the gaps between the tapered wings and the rectangular bumpers.
    for (const z of [stations[0], stations.at(-1)]) {
      const [foot, shoulder, ridge, hood, centre] = profile(z);
      const end = z < 0 ? front : back;
      face(paint,end,[0,foot[1],z],foot,shoulder,ridge,hood,centre);
    }
    box(trim,s*.814,.262,0,.073,.074,1.79);
    // Side vents, door seams and four swept exhaust tips.
    for (const z of [-.59,.58]) {
      const [,w,y,h] = section(z);
      face(black,out,[s*(w-.074),.263,z],[s*w,y,z],[s*(w+.003),y,z+.012],[s*(w-.073),.263,z+.012]);
      face(black,out,[s*w,y,z],[s*(w-.109),h-.021,z],[s*(w-.107),h-.021,z+.012],[s*(w+.003),y,z+.012]);
    }
    box(black,s*.889,.55,.745,.044,.17,.203);
    if (detailed) for (let j = 0; j < 5; j++) box(0x585551,s*.915,.49+j*.03,.745,.009,.009,.18);
    for (let i = 0; i < 4; i++) {
      const z = .49+i*.096;
      tube(i%2 ? 0x9b8976 : steel,[s*.785,.278,z],[s*1.005,.235,z+.098],.047,detailed ? 9 : 5,black);
    }
    // Glasshouse with raked pillars and a painted sail extending over the rear axle.
    const a = [s*.775,.841,-.65], b = [s*.613,1.295,-.033];
    const c = [s*.626,1.31,.838], d = [s*.803,.915,1.746];
    const e = [s*.738,1.122,1.187];
    face(glass,out,a,b,c,e,[s*.795,.89,.54]);
    face(paint,out,[s*.795,.89,.54],e,d);
    face(paint,out,e,c,d);
    face(paint,out,[s*.795,.89,.54],d,[s*.803,.88,1.746]);
    face(glass,front,a,b,[0,1.337,-.033],[0,.866,-.665]);
    face(paint,up,b,c,[0,1.349,.842],[0,1.337,-.033]);
    face(glass,back,c,d,[0,.94,1.746],[0,1.349,.842]);
    tube(trim,a,b,.032,5);
    tube(paint,b,c,.032,5);
    tube(paint,c,d,.056,5);
    tube(trim,[s*.785,.877,.545],[s*.627,1.303,.498],.023,4);
    if (detailed) {
      tube(steel,a,[s*.795,.89,.54],.009,4);
      tube(steel,[s*.795,.89,.54],e,.009,4);
      tube(steel,b,c,.009,4);
    }
    box(trim,s*.884,.918,-.421,.222,.077,.138);
    box(steel,s*.914,.92,-.348,.15,.051,.012);
  }
  if (driverDoor) return;
  box(black,0,.428,0,1.34,.31,3.98);
  // Sloped nose. Split lamps sit flush against the rake with inset gold surrounds.
  box(black,0,.49,-2.153,1.67,.07,.074);
  box(trim,0,.394,-2.072,1.734,.238,.275);
  box(black,0,.283,-2.1,1.78,.054,.317);
  box(black,0,.391,-2.215,.748,.146,.025);
  for (const s of sides) {
    const panel = (color,x1,x2,y1,y2,bias) => {
      const p = (x,y) => [s*x,y,-2.19+(y-.49)*.66-bias];
      face(color,front,p(x1,y1),p(x2,y1),p(x2,y2),p(x1,y2));
    };
    panel(gold,.358,.803,.528,.707,.006);
    panel(0x474846,.379,.782,.542,.693,.01);
    panel(black,.04,.31,.519,.559,.008);
    if (detailed) {
      panel(0xe8e3c7,.64,.758,.55,.684,.014);
      for (let j=0;j<4;j++) panel(chrome,.38,.78,.561+.035*j,.569+.035*j,.019);
      box(chrome,s*.638,.382,-2.217,.16,.058,.018);
    } else panel(chrome,.39,.77,.603,.635,.015);
    tube(trim,[s*.51,.809,-2.006],[s*.51,.875,-.64],.011,4);
  }
  // Rear valance, spoiler, recessed plate and rear window louvres.
  box(paint,0,.591,1.982,1.71,.48,.216);
  box(black,0,.663,2.102,1.615,.211,.032);
  box(trim,0,.436,2.091,1.745,.136,.16);
  box(0xb9a780,0,.646,2.127,.345,.115,.016);
  for (const s of sides) {
    box(trim,s*.579,.898,2.014,.07,.138,.095);
    if (detailed) {
      tube(steel,[s*.59,.34,1.965],[s*.59,.34,2.175],.068,10,black);
      box(trim,s*.621,.459,2.174,.119,.164,.04);
    }
  }
  box(paint,0,.967,2.018,1.77,.062,.178);
  box(trim,0,1.365,.813,1.38,.071,.149);
  for (let j = 1; j <= (detailed ? 6 : 3); j++) {
    const t = j / (detailed ? 7 : 4);
    box(trim,0,1.356-.398*t,.84+.905*t,1.24+.268*t,.024,.091);
  }
  // Polished blower and forward-facing intake.
  box(black,0,.875,-1.228,.438,.095,.68);
  box(steel,0,.97,-1.205,.35,.176,.49);
  tube(chrome,[0,.982,-1.378],[0,.982,-1.576],.101,detailed ? 14 : 7,trim);
  box(chrome,0,1.089,-1.207,.33,.099,.427);
  box(black,0,1.095,-1.426,.292,.063,.012);
  if (detailed) {
    tube(steel,[0,.982,-1.577],[0,.982,-1.589],.075,12,black);
    tube(chrome,[0,.982,-1.59],[0,.982,-1.61],.029,8);
    for (let i=0;i<5;i++) box(chrome,0,.971,-1.396+i*.094,.368,.183,.021);
    for (const s of sides) box(steel,s*.059,1.095,-1.435,.008,.064,.01);
  }
}

function wheel({ face, tube }, detailed) {
  const steps = detailed ? 20 : 10;
  const point = (x,r,i) => [x,r*Math.cos(i*2*Math.PI/steps),r*Math.sin(i*2*Math.PI/steps)];
  for (const s of sides) {
    const rings = [[0,WHEEL_RADIUS],[.099,WHEEL_RADIUS],[.136,.313],[.136,.218],[.142,.207],[.103,.183]];
    const colors = [rubber,0x34312d,rubber,steel,trim];
    for (let k=0;k<rings.length-1;k++) for (let i=0;i<steps;i++) {
      const p = (j,n) => point(s*rings[j][0],rings[j][1],n);
      const hint = minus(p(k,i),[0,0,0]);
      if (k >= 2) hint[0] = s;
      face(colors[k],hint,p(k,i),p(k,i+1),p(k+1,i+1),p(k+1,i));
    }
    face(black,[s,0,0],...Array.from({length: steps},(_,i)=>point(s*.103,.183,i)));
    for (let i=0;i<steps;i+=2) {
      face(0x4b4743,[s,0,0],point(s*.14,.056,i),point(s*.14,.056,i+.85),point(s*.111,.187,i+.84),point(s*.111,.187,i+.04));
    }
  }
  tube(steel,[-.147,0,0],[.147,0,0],.059,steps,steel);
}

// Append arbitrary triangle lists after the common actor rings. Indices
// address the combined vertex table. Each mesh is uploaded once per device.
export function addVehicleMeshes(parts) {
  const vertices = [...parts.vertices], indices = [...parts.indices], ranges = [];
  for (const detail of ['low','high']) for (const part of ['shell','door','wheel']) {
    const m = builder();
    if (part === 'wheel') wheel(m,detail === 'high');
    else body(m,detail === 'high',part === 'door');
    const start = vertices.length / 8;
    ranges[vehicleForm(part,detail)] = { first: indices.length, count: m.indices.length };
    for (const v of m.vertices) vertices.push(v);
    for (const i of m.indices) indices.push(start+i);
  }
  return { vertices: Float32Array.from(vertices), indices: Uint16Array.from(indices), ranges };
}
