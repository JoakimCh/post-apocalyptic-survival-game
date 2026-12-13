// Reusable objects. Dimensions are metres, front is -Z and the origin is
// the centre of the footprint at floor height. Recipes use fractions of
// those dimensions. Small fittings never add collision shapes.
export const sizes = {
  bed: [1.52,.84,2.04], mattress: [1.38,.21,1.91], nightstand: [.54,.58,.5],
  wardrobe: [1.34,1.94,.62], dresser: [1.2,.86,.51], bookcase: [.92,1.83,.33],
  sofa: [2.06,.88,.86], armchair: [.92,.86,.85], coffeeTable: [1.06,.41,.56],
  table: [1.26,.75,.78], desk: [1.17,.74,.59], chair: [.46,.9,.49], bench: [3,.91,.57],
  fridge: [.75,1.83,.75], stove: [.7,.91,.68], sink: [1.1,.91,.63], counter: [1.35,.91,.62],
  washer: [.65,.88,.68], toilet: [.45,.78,.7], tub: [1.58,.57,.74], vanity: [.74,.84,.5],
  television: [.64,.49,.44], radio: [.36,.19,.16], lamp: [.27,.43,.27], books: [.32,.13,.23],
  dishes: [.55,.22,.32], bottles: [.31,.31,.24], toolbox: [.48,.26,.24],
  rug: [1.84,.012,1.21], crate: [.8,.72,.72], rack: [1.9,2.1,.61], workbench: [2,.92,.77],
  bin: [.31,.41,.3], suitcase: [.75,.24,.46], carton: [.45,.38,.37],
};

const finishes = {
  wood: [0x784831,0xa2774e,0x533e32,0x906644],
  cloth: [0x677c76,0x9c5941,0x928353,0x536577,0x855853],
  paint: [0xb7b292,0x638077,0x936246,0x8f9992],
  linen: [0xddd1ad,0xcbbca3,0xb5bcb0],
  iron: [0x525555,0x625b4e], dark: [0x262726], brass: [0xb78d56],
  ceramic: [0xdfd6bd,0xb8c8be], glass: [0x394a4c], paper: [0xc5af89], rust: [0x86412b],
};
const material = { wood: 1, cloth: 2, linen: 2, paint: 3, iron: 3, brass: 3, ceramic: 4, glass: 5 };
export const wearLevels = ['new', 'worn', 'broken'];
export function condition(building, roll) {
  if (building.ruin) return 'broken';
  if (building.modular?.damaged || building.poor || building.occupied === false) return 'worn';
  return roll < (building.occupied ? .035 : .01) ? 'new' : 'worn';
}

// The low two bits are wear, bit 2 selects normal-only pieces, and
// higher bits choose the material response in the prop shader.
export function furnitureParts(kind, wear, seed, emit) {
  const [w,h,d] = sizes[kind];
  const age = wearLevels.indexOf(wear);
  const broken = age === 2;
  // Bake sun bleaching into the tint so wear also reads with sketch shading.
  const patina = color => {
    const mix = (shift, dust) => {
      const channel = color >> shift & 255;
      return Math.round(channel + (dust - channel)*age*.18);
    };
    return (mix(16,138)<<16) | (mix(8,106)<<8) | mix(0,79);
  };
  const frame = seed % 3 ? 'wood' : 'paint';
  function piece(finish, x, y, z, width, height, depth, fine = false, roll = 0) {
    const colors = finishes[finish];
    const color = colors[(seed + finish.length) % colors.length];
    emit({ x: x*w, y: (y + height/2)*h, z: z*d, width: width*w, height: height*h, length: depth*d,
      color: patina(color), roll, furniture: age + (fine ? 4 : 0) + (material[finish] ?? 0)*8 });
  }
  const sides = [-1,1];
  function legs(top, thickness = .065) {
    for (const i of sides) for (const j of sides)
      piece(frame,i*.4,0,j*.39,thickness,top,.1);
  }
  function pulls(y) {
    for (const i of sides) piece('brass',i*.23,y,-.48,.13,.035,.04,true);
  }
  function basin(y, height) {
    piece('dark',0,y,0,.72,.018,.67);
    for (const i of sides) {
      piece('ceramic',i*.43,y,0,.14,height,1);
      piece('ceramic',0,y,i*.42,.72,height,.16);
    }
    if (kind !== 'tub' && !broken) {
      piece('iron',0,y+height,.39,.046,.15,.06,true);
      piece('iron',0,y+height+.13,.26,.046,.03,.27,true);
    }
  }
  switch (kind) {
    case 'bed':
    case 'mattress': {
      const bed = kind === 'bed';
      if (bed) {
        piece(frame,0,.09,0,1,.29,1);
        piece(frame,0,.38,.46,1,broken ? .18 : .62,.08);
        for (const i of sides) piece('dark',i*.4,0,0,.09,.09,.93);
      }
      const y = bed ? .38 : 0, t = bed ? .24 : 1;
      piece('linen',0,y,0,.97,t*.94,bed ? .89 : 1);
      piece('cloth',0,y+t*.94,-.2,.98,t*.12,.52);
      if (!broken && bed) for (const i of sides) piece('linen',i*.24,.606,.29,.39,.135,.19);
      if (broken) {
        piece('dark',.16,y+t*.94,.17,.39,.025,.16);
        for (const i of sides) piece('iron',.16+i*.1,y+t*.965,.17,.024,.04,.15,true);
      }
      for (const i of sides) piece('cloth',i*.483,y+t*.32,-.2,.02,t*.62,.52,true);
      break;
    }
    case 'sofa':
    case 'armchair': {
      piece(frame,0,.05,0,.98,.26,.94);
      piece('cloth',0,.31,.36,.98,.69,.26);
      for (const i of sides) if (i < 0 || !broken) piece('cloth',i*.435,.31,-.12,.13,.4,.72);
      const n = kind === 'sofa' ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const x = .74*((i+.5)/n-.5);
        if (!broken || i !== n-1) piece('cloth',x,.31,-.13,.72/n,.21,.71);
        else for (let j=0;j<4;j++) piece('iron',x,.31,j*.15-.35,.7/n,.03,.035);
        piece('linen',x,.52,.19,.7/n,.39,.085,true);
      }
      break;
    }
    case 'chair':
    case 'bench':
      legs(.45,kind === 'chair' ? .1 : .035);
      piece(frame,0,.45,0,1,.09,1);
      for (const i of sides) piece(frame,i*.4,.54,.42,kind === 'chair' ? .11 : .035,broken ? .14 : .46,.1);
      if (!broken) piece(frame,0,.79,.42,.82,.19,.09);
      piece('cloth',0,.54,-.05,.9,.045,.77,true);
      break;
    case 'desk':
    case 'coffeeTable':
    case 'table':
    case 'workbench':
      legs(.9);
      piece(kind === 'workbench' ? 'iron' : frame,broken ? -.12 : 0,.9,0,broken ? .76 : 1,.1,1);
      for (const i of sides) piece(frame,0,.78,i*.39,.8,.12,.07,true);
      if (kind === 'desk') {
        piece(frame,-.26,.53,0,.38,.37,.82);
        piece('brass',-.26,.69,-.42,.14,.04,.05,true);
      }
      break;
    case 'bookcase':
    case 'rack':
    case 'wardrobe':
    case 'fridge': {
      const shell = kind === 'fridge' ? 'paint' : kind === 'rack' ? 'iron' : frame;
      if (kind !== 'rack') piece('dark',0,0,.455,1,.99,.09);
      for (const i of sides) piece(shell,i*.465,0,0,.07,1,.91);
      for (let i=0;i<=4;i++) {
        if (broken && i === 2) continue;
        piece(shell,0,i*.24,0,.86,.04,.9);
        if (kind === 'bookcase' && i < 4 && !broken) for (let j=0;j<4;j++)
          piece(['cloth','paper','wood','paint'][j],-.31+.11*j,.04+i*.24,0,.095,.12+.022*(j%3),.68,true);
      }
      if (kind === 'wardrobe') for (const i of sides) {
        if (broken && i > 0) continue;
        piece(shell,i*.23,.035,-.468,.45,.94,.06);
        piece('brass',i*.05,.44,-.5,.024,.093,.022,true);
      }
      if (kind === 'fridge' && !broken) {
        piece(shell,0,.04,-.47,.96,.66,.06);
        piece(shell,0,.712,-.47,.96,.27,.06);
        piece('iron',-.36,.46,-.509,.052,.19,.035,true);
      }
      break;
    }
    case 'dresser':
    case 'nightstand':
    case 'counter':
    case 'sink':
    case 'vanity': {
      const wet = kind === 'sink' || kind === 'vanity';
      piece(frame,0,0,.025,.96,.89,.85);
      piece('dark',0,.04,-.402,.94,.85,.01);
      const n = kind === 'dresser' ? 3 : 2;
      for (let i=0; i<n; i++) {
        if (broken && i === n-1) continue;
        piece(frame,0,.05+i*.84/n,-.434,.93,.84/n-.024,.065);
        pulls(.05+(i+.5)*.84/n);
      }
      if (wet) basin(.89,.11);
      else piece(kind === 'counter' ? 'ceramic' : frame,0,.89,0,1,.11,1);
      break;
    }
    case 'tub':
      piece('ceramic',0,0,0,1,.67,1);
      basin(.67,broken ? .11 : .33);
      break;
    case 'toilet':
      piece('ceramic',0,0,-.06,.66,.36,.58);
      piece('ceramic',0,.36,-.13,1,.17,.74);
      piece('dark',0,.53,-.13,.68,.02,.48);
      if (!broken) piece('ceramic',0,.38,.35,.94,.62,.29);
      break;
    case 'stove':
    case 'washer':
      piece('paint',0,0,.015,1,.98,.96);
      piece('dark',0,.14,-.48,.84,.62,.04);
      if (!broken) piece('glass',0,.2,-.502,.72,.48,.01,true);
      if (kind === 'washer') piece('ceramic',0,.98,0,1,.02,1);
      if (kind === 'stove') for (const i of sides) for (const j of sides)
        piece('iron',i*.22,.98,j*.23,.31,.02,.3);
      for (let i=0;i<4;i++) piece('iron',i*.19-.28,.83,-.48,.075,.07,.06,true);
      break;
    case 'television':
    case 'radio':
      piece(frame,0,0,0,1,1,.91);
      piece(broken ? 'dark' : kind === 'radio' ? 'iron' : 'glass',-.09,.09,-.47,.72,.82,.06);
      for (const i of sides) piece('dark',.37,.47+i*.18,-.47,.1,.11,.06,true);
      if (broken) piece('rust',-.09,.42,-.505,.54,.06,.02,false,.34);
      break;
    case 'lamp':
      piece('brass',0,0,0,.67,.07,.67);
      piece('iron',0,.07,0,.09,.55,.09);
      if (!broken) piece('linen',0,.56,0,1,.44,1);
      break;
    case 'dishes':
      for (let i=0;i<(broken ? 1 : 3);i++) piece('ceramic',-.18,.12*i,0,.49,.11,.83);
      piece('ceramic',.25,0,0,.21,.58,.38);
      piece('dark',.25,.58,0,.17,.012,.32,true);
      if (!broken) piece('ceramic',.39,.16,0,.09,.31,.07,true);
      break;
    case 'bottles':
      for (const i of sides) {
        const height = i>0 ? .49 : .71;
        piece(i>0 ? 'paint' : 'glass',i*.21,0,i*.1,.29,height,.37);
        if (!broken) piece('glass',i*.21,height,i*.1,.14,.27,.18);
        piece('paper',i*.21,.14,i*.1,.296,.21,.38,true);
      }
      break;
    case 'toolbox':
      piece('paint',0,0,0,1,.61,1);
      piece('dark',0,.61,0,.95,.032,.96);
      if (!broken) {
        piece('paint',0,.642,0,1,.21,1);
        piece('iron',0,.852,0,.36,.14,.14);
      }
      for (const i of sides) piece('iron',i*.32,.48,-.51,.09,.24,.04,true);
      break;
    case 'rug':
      piece('cloth',0,0,0,1,.75,1);
      for (const i of sides) {
        piece('paper',i*.46,.75,0,.02,.25,.96,true);
        piece('paper',0,.75,i*.46,.9,.25,.027,true);
        piece('dark',i*.419,.75,0,.012,.25,.89,true);
        piece('dark',0,.75,i*.432,.82,.25,.015,true);
      }
      break;
    case 'books':
      for (let i=0;i<(broken ? 1 : 3);i++) {
        piece('paper',i*.04,i*.33,0,.86,.25,.92);
        piece(i%2 ? 'wood' : 'cloth',i*.04,i*.33+.25,0,.89,.08,.95,true);
      }
      break;
    case 'suitcase':
      piece('cloth',0,0,0,1,.86,.92);
      if (!broken) piece(frame,0,.86,0,1,.14,.92);
      piece('iron',0,.43,-.48,.26,.12,.04,true);
      break;
    case 'bin':
    case 'carton':
    case 'crate': {
      const shell = kind === 'bin' ? 'iron' : kind === 'carton' ? 'paper' : frame;
      piece(shell,0,0,0,1,.92,1);
      piece(broken || kind === 'bin' ? 'dark' : shell,0,.92,0,.88,.08,.88);
      for (const i of sides) piece(shell,i*.4,0,-.51,.08,.98,.03,true);
      break;
    }
  }
}
