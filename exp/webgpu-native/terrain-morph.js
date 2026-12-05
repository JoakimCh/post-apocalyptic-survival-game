import { ROOT, sampleHeight, tile } from './tiles.js?v=native-11';

export const MORPH_SECONDS = 0.25;

export class TerrainMorph {
  sources = new Map();
  shown = new Map();
  plan = null;

  update(plan, seconds, enabled) {
    if (!enabled) {
      this.plan = null;
      this.shown.clear();
      this.sources.clear();
      return this.sources;
    }
    for (const [key, source] of this.sources) {
      if (seconds >= source.start + MORPH_SECONDS) this.sources.delete(key);
    }
    if (this.plan === plan) return this.sources;
    const sources = new Map();
    for (const patch of plan.shown) {
      const current = this.sources.get(patch.key);
      if (current) {
        sources.set(patch.key, current);
        continue;
      }
      if (this.shown.has(patch.key)) continue;
      for (let size = 2 * patch.size; size <= ROOT; size *= 2) {
        const key = tile(Math.floor(patch.x / size) * size, Math.floor(patch.z / size) * size, size).key;
        const ancestor = this.shown.get(key);
        if (!ancestor || !plan.retained.has(key)) continue;
        // If a child refines during a blend, keep its ancestor and the original clock.
        sources.set(patch.key, this.sources.get(key) ?? { parent: ancestor, start: seconds });
        break;
      }
    }
    this.shown = new Map(plan.shown.map(patch => [patch.key, patch]));
    this.sources = sources;
    this.plan = plan;
    return sources;
  }

  heightAt(patch, x, z, seconds) {
    const fine = sampleHeight(patch, x, z);
    const source = this.sources.get(patch.key);
    if (!source) return fine;
    const coarse = sampleHeight(source.parent, x, z);
    const t = Math.max(0, Math.min(1, (seconds - source.start) / MORPH_SECONDS));
    return coarse + (fine - coarse) * t * t * (3 - 2 * t);
  }
}
