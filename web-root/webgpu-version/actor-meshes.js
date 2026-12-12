// Every rigid part shares one topology. Four rings form a sculpted profile,
// with the wheel's axis along x. Detail.z selects the profile for actors.
export const FORM = Object.freeze({ panel: 0, limb: 1, oval: 2, chest: 3, ear: 4, cabin: 5, wheel: 6, boot: 7, head: 8, body: 9 });
const SIDES = 12;
export const FORM_VERTICES = SIDES * 4;

export function actorMeshes() {
  const data = [], indices = [];
  for (let i = 0; i < SIDES; i++) {
    const j = (i + 1) % SIDES;
    for (let ring = 0; ring < 3; ring++) {
      const a = ring * SIDES + i, b = ring * SIDES + j;
      indices.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
    }
    if (i > 0 && i < SIDES - 1) {
      const end = SIDES * 3;
      indices.push(0, i, j, end, end + j, end + i);
    }
  }
  // Cross sections are [height, half width, half depth, fore/aft offset].
  const profiles = [
    [[-1,.93,.93],[-.86,1,1],[.86,1,1],[1,.93,.93]],
    [[-1,.64,.64],[-.77,.77,.77],[.60,1,1],[1,.8,.8]],
    [[-1,.46,.46],[-.44,.93,.94],[.38,1,1],[1,.5,.54]],
    [[-1,.72,.86],[-.55,.79,.92],[.65,1,1],[1,.81,.82]],
    [[-1,1,1],[-.72,.97,.89],[.36,.53,.46,.2],[1,.09,.09,.45]],
    [[-1,1,1],[-.76,.98,.93],[.83,.82,.57,.10],[1,.78,.52,.11]],
    [[-1,.88,.88],[-.72,1,1],[.72,1,1],[1,.88,.88]],
    [[-1,.92,.97],[-.65,1,1],[.24,.94,.91],[1,.76,.52,.35]],
    [[-1,.62,.69,-.11],[-.37,.93,.93],[.51,1,1],[1,.7,.76,.08]],
    [[-1,.88,.94],[-.60,.98,.99],[.48,1,1],[1,.87,.91]],
  ];
  profiles.forEach((rings, form) => {
    const square = [FORM.panel, FORM.cabin, FORM.boot].includes(form);
    const power = form === FORM.body ? 0.31 : square ? 0.21 : form === FORM.wheel ? 1 : 0.78;
    const curve = a => Math.abs(a) < 1e-6 ? 0 : Math.sign(a) * Math.abs(a) ** power;
    for (const [r, [y, w, d, shift = 0]] of rings.entries()) {
      for (let i = 0; i < SIDES; i++) {
        const angle = 2 * Math.PI * i / SIDES;
        const c = Math.cos(angle), s = Math.sin(angle);
        const edge = r === 0 ? -1 : r === 3 ? 1 : 0;
        const nx = c * Math.abs(c) ** (1 - power), nz = s * Math.abs(s) ** (1 - power);
        const tilt = form === FORM.cabin ? 0.42 : form === FORM.ear ? 0.3 : 0;
        const ny = edge ? edge * (square ? 3 : 1.3) : tilt;
        if (form === FORM.wheel) data.push(y, c * w, s * d, 1, ny, nx, nz, 0);
        else data.push(curve(c) * w, y, curve(s) * d + shift, 1, nx, ny, nz, 0);
      }
    }
  });
  return { vertices: new Float32Array(data), indices: new Uint16Array(indices) };
}
