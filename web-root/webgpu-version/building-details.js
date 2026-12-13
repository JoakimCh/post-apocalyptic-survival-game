import { pushBlocker } from './collision.js?v=native-112-handling';
import { STOREY_HEIGHT } from '../shared/modular-building.js?v=roadside-28';
import { sitePoint } from '../shared/roadside-sites.js?v=roadside-28';
import { paletteColor, pushBox, surfaceCode, SURFACE } from './prop-record.js?v=native-112-handling';

// Small architectural projections stay with the lot when its shell opens.
// Coordinates in metres from the front left corner, positive z into the building.
export function buildingDetails(out, site, building, shape, palette, { close = true, blockers = null } = {}) {
  const { width: w, length: d, modular, type, variant, detail } = building;
  const { roof, rise, storeys } = shape;
  const entry = modular.door + 1;
  const adobe = modular.style === 'adobe';
  const metal = 0x50483e, enamel = [0x854536, 0x406862, 0x986833, 0x58606b][variant];
  const cream = 0xceb996, rust = 0x75452e;
  const box = (x, h, z, width, height, length, tint, style = 'none') => {
    // At 256 m keep the silhouette (stacks, canopies and balcony fronts).
    // Narrow trim, hose pipes and end rails become legible in the two closest levels.
    const volume = width * height * length;
    if (!close && volume < 0.25) return;
    if (blockers && volume < 0.17 && !(type === 'apartments' && height > 0.9)) return;
    const at = sitePoint(site, building.along - w / 2 + x, building.depth - d / 2 + z);
    if (blockers) {
      pushBlocker(blockers, at.x, building.y + h - height / 2, at.z, height, width / 2, length / 2, -site.yaw);
      return;
    }
    pushBox(out, { ...at, y: building.y + h - height / 2, width, height, length,
      yaw: -site.yaw, color: paletteColor(tint), code: surfaceCode(SURFACE.BOX, style) });
  };
  // Rainwater goods, capped corner boards and projecting brick pilasters.
  if (close && !adobe) {
    const x = detail < 0.5 ? 0.3 : w - 0.3;
    const bottom = modular.damaged ? 1.2 + detail : 0.18;
    box(x, (roof + bottom) / 2, -0.2, 0.105, roof - bottom, 0.11, metal);
    box(x, roof - 0.08, -0.17, 0.24, 0.23, 0.25, rust);
    if (!modular.damaged) box(x, 0.19, -0.31, 0.11, 0.12, 0.34, metal);
    if (modular.style === 'timber') {
      for (const end of [0, w]) box(end, roof / 2, -0.12, 0.22, roof, 0.08, cream);
    } else if (modular.style === 'brick') {
      for (const end of [0, w]) box(end, roof / 2, -0.11, 0.38, roof, 0.21, palette.accent, 'brick');
    } else {
      box(w / 2, roof - 0.12, -0.13, w + 0.32, 0.24, 0.28, palette.trim, 'concrete');
    }
  }
  switch (type) {
    case 'house': {
      // Chimney penetrating the ridge and a cap with two clay pots.
      const x = detail < 0.5 ? w * 0.24 : w * 0.76;
      const h = roof + rise;
      box(x, h + 0.35, d / 2, 0.83, 1.68, 0.72, adobe ? palette.wall : 0x894e37, adobe ? 'adobe' : 'brick');
      box(x, h + 1.19, d / 2, 0.99, 0.13, 0.88, metal);
      for (const offset of [-0.2, 0.2]) box(x + offset, h + 1.4, d / 2, 0.23, 0.34, 0.24, rust);
      if (!adobe) box(w / 2, roof, -0.22, w + 0.54, 0.16, 0.18, metal);
      break;
    }
    case 'shop':
      // Kick panels and transom bars stop at the recessed entry.
      for (const [a, b] of [[0.5, entry - 1], [entry + 1, w - 0.5]]) {
        if (b <= a) continue;
        box((a + b) / 2, 0.28, -0.14, b - a, 0.29, 0.08, enamel);
        if (!adobe) box((a + b) / 2, 2.04, -0.135, b - a, 0.065, 0.07, metal);
      }
      box(w / 2, 2.49, -0.15, w, 0.13, 0.22, cream);
      break;
    case 'apartments':
      // The upper floors have full-height openings above the existing first balcony.
      for (let floor = 2; floor < storeys; floor++) {
        const y = floor * STOREY_HEIGHT;
        box(entry, y - 0.08, -0.68, 3.7, 0.16, 1.36, palette.floor, 'concrete');
        box(entry, y + 0.47, -1.3, 3.7, 0.94, 0.09, palette.accent);
        for (const sign of [-1, 1]) box(entry + sign * 1.8, y + 0.47, -0.69, 0.1, 0.94, 1.26, palette.accent);
      }
      box(entry, STOREY_HEIGHT + 0.92, -1.66, 6.1, 0.09, 0.15, metal);
      break;
    case 'motel':
      // Stepped stucco end bays and a sun hood over the rooms.
      for (const end of [1.5, w - 1.5]) {
        box(end, roof + 0.78, 0, 3.1, 0.38, 0.32, palette.accent);
        box(end, roof + 1.02, 0, 2.15, 0.18, 0.34, enamel);
      }
      box(w / 2, 2.53, -0.75, w, 0.16, 1.6, cream);
      box(w / 2, 2.49, -1.56, w, 0.19, 0.07, enamel);
      break;
    case 'diner':
      for (const h of [roof + 0.1, roof + 0.47]) box(w / 2, h, -0.17, w + 0.36, 0.13, 0.2, enamel);
      box(entry, 2.42, -1.72, 7.24, 0.18, 0.1, cream);
      box(w * 0.23, roof + 0.75, d * 0.66, 1.25, 1.5, 0.82, metal);
      box(w * 0.23, roof + 1.53, d * 0.66, 1.52, 0.13, 1.04, rust);
      break;
    case 'fuel':
      // A tiled vertical fin at the service counter, with paired enamel ribs.
      box(0.67, roof / 2 + 0.92, -0.19, 0.92, roof + 1.84, 0.44, cream);
      for (const x of [0.5, 0.84]) box(x, roof / 2 + 1.38, -0.43, 0.11, roof + 1.22, 0.08, enamel);
      box(0.67, roof + 2.02, -0.19, 0.68, 0.36, 0.42, enamel);
      break;
    case 'works': {
      const x = w * 0.27, z = d * 0.63;
      const h = 3.2 + detail * 4;
      box(x, roof + h / 2, z, 1.14, h, 1.14, 0x87513e, 'brick');
      for (const y of [h * 0.6, h - 0.28]) box(x, roof + y, z, 1.23, 0.14, 1.23, metal);
      box(x, roof + h, z, 0.89, 0.035, 0.89, 0x241e19);
      box(w + 0.92, 3.68, 9.5, 2, 0.16, 5.3, rust);
      break;
    }
    case 'warehouse':
      box(w / 2, 4.42, -0.95, w + 0.16, 0.16, 2.1, metal);
      box(w / 2, 4.39, -2.01, w + 0.16, 0.22, 0.08, rust);
      for (const x of [0.32, w - 0.32]) {
        box(x, 2.2, -0.2, 0.23, 4.4, 0.28, metal);
        box(x, 0.65, -0.22, 0.26, 1.3, 0.32, 0xb17a31);
      }
      break;
    case 'school':
      // Paired entrance piers and the contrasting edge of the existing rain canopy.
      for (const side of [-1, 1]) box(entry + side * 2.2, 1.48, -1.74, 0.25, 2.96, 0.25, palette.trim);
      box(entry, 3, -2, 4.9, 0.29, 0.14, enamel);
      for (let i = 1; i < storeys; i++) box(w / 2, i * STOREY_HEIGHT - 0.1, -0.12, w, 0.18, 0.21, cream);
      break;
    case 'church':
      if (adobe) {
        box(entry, 2.52, -0.24, 2.55, 0.23, 0.55, 0x60402c, 'timber');
        for (const side of [-1, 1]) box(entry + side * 1.08, 1.2, -0.17, 0.28, 2.4, 0.4, palette.accent);
      } else {
        const x = w - 1.9, h = roof + rise + 4.5;
        box(x, h - 0.1, -0.5, 3.75, 0.24, 3.75, cream);
        box(x, h - 1.4, -2.26, 1.22, 1.75, 0.09, 0x302921);
        for (let i = 0; i < 5; i++) box(x, h - 2 + i * 0.3, -2.34, 1.28, 0.1, 0.17, palette.trim);
      }
      break;
  }
}
