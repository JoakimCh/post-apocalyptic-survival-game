import { bridgePoint, masonryArch, throughTruss } from '../shared/bridge-structures.js?v=roadside-6';
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { railPose, RAIL_BED_HALF_WIDTH, RAIL_GAUGE, stationPlatformSide } from '../shared/railway-layout.js?v=roadside-6';

const SECTION_LENGTH = 230;
const SLEEPER_SPACING = 0.72;
const PORTAL_COLOR = 0x96866e;

// A strip along the track from a to b with the given cross-section ([offset, height] pairs).
// Each vertex also gets a colour: the point's `shade` (dark deep inside a tunnel), times `tint`
// (offset, point) where given, for weathering that varies across and along the strip.
function addRibbon(out, a, b, crossSection, endSection = crossSection, tint = null) {
  out.colors ??= [];
  const ends = [[a, crossSection], [b, endSection]].map(([point, section]) => section.map(([offset, height]) => {
    const shade = point.shade ?? 1;
    const [r, g, bl] = tint ? tint(offset, point) : [1, 1, 1];
    return { at: [point.x + offset * Math.cos(point.yaw), point.y + height, point.z - offset * Math.sin(point.yaw)],
      color: [r * shade, g * shade, bl * shade] };
  }));
  const [va, vb] = ends;
  for (let i = 1; i < va.length; i++) {
    for (const v of [va[i - 1], vb[i - 1], va[i], va[i], vb[i - 1], vb[i]]) {
      out.push(...v.at);
      out.colors.push(...v.color);
    }
  }
}

// `smooth` shares normals across the cross-section, for curved surfaces such as a tunnel lining,
// which would otherwise show each facet as a band of light or shadow.
function mesh(vertices, material, smooth = false) {
  let geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const colors = vertices.colors ?? [];
  while (colors.length < vertices.length) colors.push(1);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (smooth) geometry = mergeVertices(geometry, 1e-3);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

// A repeatable 0-1 value for a number, for weathering that stays put between visits.
const hash = n => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function createRailwayScene(scene, plan, groundAt, prepare) {
  if (!plan) return () => {};
  const materials = {
    masonry: new THREE.MeshLambertMaterial({ color: 0x9d866a, side: THREE.DoubleSide, vertexColors: true }),
    gravel: new THREE.MeshLambertMaterial({ color: 0x635b4f, side: THREE.DoubleSide, vertexColors: true }),
    panels: new THREE.MeshLambertMaterial({ color: 0x3f3b37, side: THREE.DoubleSide, vertexColors: true }),
    // Years without traffic have rusted the rails brown.
    rails: new THREE.MeshLambertMaterial({ color: 0x86604a, side: THREE.DoubleSide, vertexColors: true }),
    joints: new THREE.MeshLambertMaterial({ color: 0x766b58, side: THREE.DoubleSide, vertexColors: true }),
    lining: new THREE.MeshLambertMaterial({ color: 0x5c5145, side: THREE.DoubleSide, vertexColors: true }),
    boxes: new THREE.MeshLambertMaterial(),
    signs: new THREE.MeshBasicMaterial({ transparent: true }),
  };
  for (const material of Object.values(materials)) prepare(material);
  const box = new THREE.BoxGeometry();
  const transform = new THREE.Object3D();
  transform.rotation.order = 'YXZ';
  const color = new THREE.Color();
  const addBoxes = (group, boxes) => {
    if (!boxes.length) return;
    const instances = new THREE.InstancedMesh(box, materials.boxes, boxes.length);
    for (const [i, b] of boxes.entries()) {
      transform.position.set(b.x, b.y, b.z);
      transform.rotation.set(b.pitch ?? 0, b.yaw ?? 0, b.roll ?? 0);
      transform.scale.set(b.w, b.h, b.d);
      transform.updateMatrix();
      instances.setMatrixAt(i, transform.matrix);
      instances.setColorAt(i, color.setHex(b.color).multiplyScalar(b.shade ?? 1));
    }
    instances.computeBoundingSphere();
    group.add(instances);
    return instances;
  };

  const pose = s => railPose(plan.points, s);
  // Daylight reaches only a little way into a tunnel: the track, lining and sleepers darken over
  // the first 45 m from each portal.
  const tunnelShade = s => {
    const bore = plan.tunnels.find(tunnel => s > tunnel.start && s < tunnel.end);
    if (!bore) return 1;
    const depth = Math.min(s - bore.start, bore.end - s);
    const t = Math.max(0, Math.min(1, (depth - 3) / 42));
    return 1 - 0.74 * t * t * (3 - 2 * t);
  };
  const planes = plan.points.map((point, i, points) => {
    const from = points[i - 1] ?? point, to = points[i + 1] ?? point;
    return { ...point, yaw: Math.atan2(to.x - from.x, to.z - from.z), shade: tunnelShade(point.s) };
  });
  const shaded = s => ({ ...pose(s), shade: tunnelShade(s) });
  // Rust varies along each rail, a little redder or darker from one length to the next.
  const railRust = side => (offset, point) => {
    const v = 0.84 + 0.3 * hash(Math.floor(point.s / 11.9) * 2 + side);
    return [v * 1.04, v, v * 0.94];
  };
  // Ballast: darker and oil-stained between the rails, dusty with drifted sand towards its
  // shoulders, and patchy along the line. Not in tunnels, where no sand blows.
  const ballastTint = (offset, point) => {
    const patch = 0.88 + 0.24 * hash(Math.floor(point.s / 7.5) + 0.37 * Math.sign(offset));
    const sand = point.bore ? 0 : Math.max(0, Math.min(1, (Math.abs(offset) - 1.2) / 1.3)) * (0.55 + 0.45 * hash(point.s * 0.21));
    const middle = Math.abs(offset) < 1 ? 0.9 : 1;
    return [patch * middle * (1 + 0.42 * sand), patch * middle * (1 + 0.32 * sand), patch * middle * (1 + 0.12 * sand)];
  };
  const sections = [];
  const lining = Array.from({ length: 13 }, (_, i) => {
    const angle = Math.PI * i / 12;
    return [3.75 * Math.cos(angle), 1.65 + 4 * Math.sin(angle)];
  });
  lining.unshift([3.75, -0.35]);
  lining.push([-3.75, -0.35]);
  const position = (at, offset, height) => ({
    x: at.x + Math.cos(at.yaw) * offset, z: at.z - Math.sin(at.yaw) * offset, y: at.y + height, yaw: at.yaw,
  });

  function makeTrack(first, last) {
    const group = new THREE.Group();
    const ballast = [], rails = [], roadPanels = [], roof = [], joints = [], boxes = [], sleepers = [];
    for (let i = first + 1; i <= last; i++) {
      const a = planes[i - 1], b = planes[i];
      const bedProfile = point => point.crossing
        ? [[-2.05, 0.082], [-1.6, 0.082], [1.6, 0.082], [2.05, 0.082]]
        : [[-RAIL_BED_HALF_WIDTH, point.bridge ? -0.8 : -0.21], [-1.6, 0.018], [1.6, 0.018],
          [RAIL_BED_HALF_WIDTH, point.bridge ? -0.8 : -0.21]];
      const crossing = a.crossing || b.crossing;
      addRibbon(crossing ? roadPanels : ballast, a, b, bedProfile(a), bedProfile(b), crossing ? null : ballastTint);
      if (a.bridge && b.bridge) {
        for (const side of [-1, 1]) {
          const edge = side * 2.93;
          addRibbon(rails, a, b, [[edge, -0.62], [edge, 0.78], [edge + side * 0.16, 0.78]]);
        }
      }
      for (const side of [-1, 1]) {
        const offset = side * RAIL_GAUGE / 2;
        const railProfile = point => point.crossing
          ? [[offset - 0.062, 0.092], [offset - 0.045, 0.118], [offset + 0.045, 0.118], [offset + 0.062, 0.092]]
          : [[offset - 0.042, 0.11], [offset - 0.035, 0.245], [offset + 0.035, 0.245], [offset + 0.042, 0.11]];
        addRibbon(rails, a, b, railProfile(a), railProfile(b), railRust(side));
      }
      if (a.bore && a.s >= a.bore.start - 4 && b.s <= a.bore.end + 4) {
        addRibbon(roof, a, b, lining);
        const frame = Math.floor(a.s / 13.5) * 13.5 + 13.5;
        if (frame < b.s) {
          const lip = lining.map(([x, y]) => [x * 0.982, y * 0.99]);
          addRibbon(joints, shaded(frame - 0.08), shaded(frame + 0.09), lip);
          const at = pose(frame);
          const shade = tunnelShade(frame);
          for (const side of [-1, 1]) {
            boxes.push({ ...position(at, side * 3.61, 0.9), w: 0.1, h: 0.12, d: 0.36, color: 0x9a8058, shade });
          }
        }
      }
    }
    let segment = first;
    const start = planes[first].s, end = planes[last].s;
    for (let s = Math.ceil(start / SLEEPER_SPACING) * SLEEPER_SPACING; s < end; s += SLEEPER_SPACING) {
      while (planes[segment + 1].s < s) segment++;
      if (planes[segment].crossing || planes[segment + 1].crossing) {
        // A crossing is decked with heavy timber planks, worn grey, laid either side of each rail
        // with a flangeway left open for the wheels.
        const n = Math.round(s / SLEEPER_SPACING);
        const at = pose(s);
        for (const [offset, width] of [[-1.42, 1.18], [0, 1.25], [1.42, 1.18]]) {
          const wear = hash(n * 3 + offset + 0.31);
          const color = new THREE.Color(0x5d5247).lerp(new THREE.Color(0x8a8072), wear);
          boxes.push({ ...position(at, offset, 0.07), w: width, h: 0.1, d: SLEEPER_SPACING - 0.07,
            color: color.getHex(), yaw: at.yaw + (hash(n + offset) - 0.5) * 0.012 });
        }
        continue;
      }
      // Old sleepers: weathered to different greys and browns, a few knocked askew or gone.
      const n = Math.round(s / SLEEPER_SPACING);
      const bridge = planes[segment].bridge;
      if (!bridge && hash(n) < 0.035) continue;
      const at = pose(s);
      const wear = hash(n + 0.5);
      const color = new THREE.Color(0x4e3b2e).lerp(new THREE.Color(0x6e6458), wear * wear * 0.8);
      const askew = (hash(n + 0.25) - 0.5) * (hash(n + 0.75) < 0.12 ? 0.22 : 0.05);
      sleepers.push({ ...position(at, (hash(n + 0.9) - 0.5) * 0.08, 0.07), yaw: at.yaw + askew, w: 2.56, h: 0.13, d: 0.235,
        color: color.getHex(), shade: tunnelShade(s) });
    }
    if (ballast.length) group.add(mesh(ballast, materials.gravel));
    if (roadPanels.length) group.add(mesh(roadPanels, materials.panels));
    if (rails.length) group.add(mesh(rails, materials.rails));
    if (roof.length) group.add(mesh(roof, materials.lining, true));
    if (joints.length) group.add(mesh(joints, materials.joints));
    addBoxes(group, boxes);
    return { group, sleepers: addBoxes(group, sleepers) };
  }

  for (let first = 0; first < planes.length - 1;) {
    let last = first + 1;
    while (last < planes.length - 1 && planes[last].s < planes[first].s + SECTION_LENGTH) last++;
    const { x, z } = planes[(first + last) >> 1];
    sections.push({ x, z, first, last, object: null });
    first = last;
  }

  function buildRailBridge(span, from, to, divisions, first, last) {
    const group = new THREE.Group();
    const boxes = [];
    const arches = [];
    const start = span.start, end = span.end;
    if (span.style === 'truss') {
      boxes.push(...throughTruss(start, end, pose, { edge: 2.79, rise: 5.35, size: 0.24, color: 0x624b40 }));
    }
    function pier(s, width, depth, top, tint, shift) {
      for (const offset of shift) {
        const at = pose(Math.min(end, Math.max(start, s + offset)));
        const land = groundAt(at.x, at.z);
        const height = at.y + top - land.height + 0.65;
        if (land.roadDistance < 12 || height <= 0.85) continue;
        boxes.push({ ...bridgePoint(at, 0, top - height / 2), w: width, h: height, d: depth, color: tint });
        if (span.style === 'girder') boxes.push({ ...bridgePoint(at, 0, -0.85),
          w: 5.05, h: 0.55, d: 2.7, color: 0x9b8e75 });
        return;
      }
    }
    if (span.style === 'arch') {
      for (let i = first; i < last; i++) {
        const a = start + i * (end - start) / divisions, b = start + (i + 1) * (end - start) / divisions;
        const center = pose((a + b) / 2);
        const depth = center.y - groundAt(center.x, center.z).height;
        const rise = Math.min(7.8, Math.max(2.4, depth * 0.58));
        arches.push(...masonryArch(a, b, pose, { width: 2.66, rise }));
        pier(a, 5.32, 1.95, -1.95, 0x978269, [0]);
      }
    } else if (span.style === 'girder') {
      const deck = [];
      for (let i = first; i < last; i++) {
        const a = start + i * (end - start) / divisions, b = start + (i + 1) * (end - start) / divisions;
        // Shallow steel girders preserve the road clearance provided by the rail profile.
        for (let s = a; s < b; s += 6) {
          const pa = pose(s), pb = pose(Math.min(s + 6, b));
          for (const side of [-1, 1]) {
            const edge = side * 2.62;
            addRibbon(deck, pa, pb, [[edge, -0.46], [edge, -0.87], [edge - side * 0.18, -0.87]]);
          }
        }
        if (i) pier(a, 3.1, 2.1, -1.06, 0x887e6d, [0, -9, 9, -14, 14]);
      }
      if (deck.length) group.add(mesh(deck, materials.rails));
    }
    if (first === 0) pier(from, 5.4, 2.6, -0.72, 0x958573, [0]);
    if (last === divisions) pier(to, 5.4, 2.6, -0.72, 0x958573, [0]);
    if (arches.length) group.add(mesh(arches, materials.masonry));
    addBoxes(group, boxes);
    return group;
  }

  for (const span of plan.bridges) {
    const length = span.end - span.start;
    const divisions = span.style === 'truss' ? 1 : Math.max(1, Math.round(length / 22));
    for (let first = 0; first < divisions; first += 7) {
      const last = Math.min(first + 7, divisions);
      const from = span.start + length * first / divisions, to = span.start + length * last / divisions;
      const { x, z } = pose((from + to) / 2);
      sections.push({ x, z, build: () => ({ group: buildRailBridge(span, from, to, divisions, first, last) }), object: null });
    }
  }

  function portal(s, inward) {
    const group = new THREE.Group();
    const at = pose(s);
    const boxes = [];
    for (const side of [-1, 1]) {
      boxes.push({ ...position(at, side * 4.25, 2.8), w: 1.05, h: 6.25, d: 1.55, color: PORTAL_COLOR },
        { ...position(at, side * 6.45, 1.25), w: 3.7, h: 3.1, d: 1.8, color: 0x7c705e });
    }
    boxes.push({ ...position(at, 0, 6.14), w: 9.55, h: 0.9, d: 2.05, color: PORTAL_COLOR });
    // Fill the corners between the arch ring and the frame. The hill is cut away behind the face,
    // so open corners would show the land on the other side.
    for (let y = 2.4; y < 5.8; y += 0.4) {
      const lift = Math.min(1, (y - 0.2 - 1.87) / 4);
      const inner = 4.0 * Math.sqrt(Math.max(0, 1 - lift * lift));
      if (inner > 3.9) continue;
      for (const side of [-1, 1]) {
        boxes.push({ ...position(at, side * (inner + 4) / 2, y), w: 4.05 - inner, h: 0.42, d: 1.45, color: PORTAL_COLOR });
      }
    }
    for (let i = 1; i < lining.length - 2; i++) {
      const [x0, y0] = lining[i], [x1, y1] = lining[i + 1];
      const length = Math.hypot(x1 - x0, y1 - y0);
      boxes.push({ ...position(at, (x0 + x1) / 2 * 1.07, (y0 + y1) / 2 + 0.22),
        w: length + 0.07, h: 0.58, d: 2.1, roll: Math.atan2(y1 - y0, x1 - x0),
        color: i % 3 === 0 ? 0xa99778 : PORTAL_COLOR });
    }
    addBoxes(group, boxes);
    const sill = pose(s - inward * 2);
    const cut = [];
    addRibbon(cut, sill, at, lining.map(([x, y]) => [x * 1.035, y + 0.10]));
    group.add(mesh(cut, materials.lining));
    return group;
  }

  for (const { start, end } of plan.tunnels) {
    for (const [s, inward] of [[start, 1], [end, -1]]) {
      const { x, z } = pose(s);
      sections.push({ x, z, build: () => ({ group: portal(s, inward) }), object: null });
    }
  }

  function crossingSigns(crossing) {
    const group = new THREE.Group();
    const boxes = [];
    for (const approach of [-1, 1]) {
      const side = 7.1 * approach;
      const along = 11 * approach;
      const x = crossing.x + Math.cos(crossing.yaw) * side + Math.sin(crossing.yaw) * along;
      const z = crossing.z - Math.sin(crossing.yaw) * side + Math.cos(crossing.yaw) * along;
      const y = groundAt(x, z).height;
      boxes.push({ x, y: y + 1.31, z, yaw: crossing.yaw, w: 0.11, h: 2.62, d: 0.13, color: 0x70685b });
      for (const roll of [-0.58, 0.58]) {
        boxes.push({ x, y: y + 2.56, z, yaw: crossing.yaw, roll, w: 0.94, h: 0.14, d: 0.075, color: 0xc5bba4 });
      }
    }
    // Faded paint on the road: a stop line on each approach and the warning cross before it.
    const paint = 0xcfc8b4;
    for (const approach of crossing.street ? [] : [-1, 1]) {
      const mark = (along, side, w, d, turn = 0) => {
        const x = crossing.x + Math.cos(crossing.yaw) * side + Math.sin(crossing.yaw) * along;
        const z = crossing.z - Math.sin(crossing.yaw) * side + Math.cos(crossing.yaw) * along;
        boxes.push({ x, y: groundAt(x, z).height + 0.05, z, yaw: crossing.yaw + turn, w, h: 0.03, d, color: paint });
      };
      const lane = -approach * 2.05;
      mark(approach * 9.5, lane, 3.5, 0.42);
      for (const turn of [-0.42, 0.42]) mark(approach * 19, lane, 0.32, 5.6, turn);
    }
    addBoxes(group, boxes);
    return group;
  }
  for (const crossing of plan.crossings) sections.push({
    x: crossing.x, z: crossing.z, build: () => ({ group: crossingSigns(crossing) }), object: null,
  });

  function stationSign(station) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#293638';
    ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = '#b2a68e';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, 500, 84);
    ctx.fillStyle = '#e6d8ba';
    ctx.font = 'bold 39px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(station.name, 256, 50, 484);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = materials.signs.clone();
    material.map = texture;
    material.side = THREE.DoubleSide;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.2), material);
    sign.userData.ownedMaterial = true;
    return sign;
  }
  function makeStation(station) {
    const group = new THREE.Group();
    const side = stationPlatformSide(station);
    const along = (offset, height, run) => position({
      ...station, x: station.x + Math.sin(station.yaw) * run, z: station.z + Math.cos(station.yaw) * run,
    }, side * offset, height);
    const boxes = [];
    const add = (offset, height, run, w, h, d, color) => boxes.push({
      ...along(offset, height, run), w, h, d, color,
    });
    add(4.75, -0.55, 0, 5.4, 2.55, 88, 0x6b665d);
    add(4.65, 0.76, 0, 5.15, 0.17, 88, 0x8e8c85);
    add(2.22, 0.86, 0, 0.14, 0.04, 88, 0xb99a58);
    for (const end of [-1, 1]) {
      boxes.push({ ...along(4.75, 0.38, end * 46.5), pitch: end * 0.155,
        w: 5.06, h: 0.18, d: 5.06, color: 0x9a907d });
    }
    // Painted boards in faded oxide red over a dark plinth, so the depot stands out from the sand.
    add(9.9, 2.12, -5, 4.8, 4.3, 16, 0x7d4a3b);
    add(9.9, 0.3, -5, 4.95, 0.66, 16.15, 0x4c463f);
    add(9.9, 4.43, -5, 5.6, 0.45, 17.2, 0x594c42);
    add(5.5, 3.47, -5, 6.9, 0.22, 23, 0x655448);
    for (const run of [-14, -5, 4]) {
      add(3, 2.06, run, 0.16, 2.6, 0.16, 0x675548);
      add(7.43, 2.51, run, 0.15, 1.1, 1.55, 0xd6cbb2);
      add(7.34, 2.51, run, 0.10, 0.91, 1.36, 0x403f39);
    }
    for (const run of [-29, 21, 34]) {
      add(6, 1.25, run, 0.56, 0.14, 1.95, 0x604b39);
      add(6, 0.99, run, 0.45, 0.39, 0.21, 0x65584a);
      add(6, 0.99, run + 0.7, 0.45, 0.39, 0.21, 0x65584a);
    }
    add(7.43, 1.82, -1.9, 0.13, 2.18, 1.05, 0x59463a);
    add(7.35, 1.815, -2.15, 0.12, 2.15, 0.7, 0x746050);
    add(10.65, 5.05, 0, 0.52, 1.2, 0.63, 0x756557);
    for (const run of [-43, 43]) {
      for (let i = 0; i < 4; i++) {
        add(8.0 + i * 0.32, 0.58 - i * 0.16, run, 0.39, 0.22, 2.6, 0xa89a81);
      }
      add(6.6, 2.04, run * 0.8, 0.12, 2.75, 0.12, 0x686159);
      add(6.6, 3.43, run * 0.8, 0.39, 0.15, 0.28, 0x8b8167);
    }
    addBoxes(group, boxes);
    const sign = stationSign(station);
    const p = along(2.87, 3.02, -5);
    sign.position.set(p.x, p.y, p.z);
    sign.rotation.y = station.yaw + Math.PI / 2;
    group.add(sign);
    return group;
  }
  for (const station of plan.stations) sections.push({
    x: station.x, z: station.z, build: () => ({ group: makeStation(station) }), object: null,
  });

  let previousX = Infinity, previousZ = Infinity, previousRange, pending;
  return (x, z, range) => {
    if (!pending && range === previousRange && Math.hypot(x - previousX, z - previousZ) < 55) return;
    previousX = x;
    previousZ = z;
    previousRange = range;
    const arrivals = [];
    for (const section of sections) {
      const distance = Math.hypot(x - section.x, z - section.z);
      if (distance < Math.min(range + 130, 4300) && !section.object) {
        arrivals.push({ section, distance });
      }
      if (!section.object) continue;
      section.object.group.visible = distance < range + 130;
      if (section.object.sleepers) section.object.sleepers.visible = distance < 530;
      if (distance < Math.min(range + 550, 4850)) continue;
      section.object.group.removeFromParent();
      section.object.group.traverse(object => {
        if (object.geometry && object.geometry !== box) object.geometry.dispose();
        if (object.userData.ownedMaterial) {
          object.material.map.dispose();
          object.material.dispose();
        }
        if (object.isInstancedMesh) object.dispose();
      });
      section.object = null;
    }
    arrivals.sort((a, b) => a.distance - b.distance);
    pending = arrivals.length > 3;
    for (const { section, distance } of arrivals.slice(0, 3)) {
      const object = section.build ? section.build() : makeTrack(section.first, section.last);
      section.object = object;
      if (object.sleepers) object.sleepers.visible = distance < 530;
      scene.add(object.group);
    }
  };
}
