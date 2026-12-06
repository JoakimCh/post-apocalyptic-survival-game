const ENTER_SPEED = 105;
const EXIT_SPEED = 75;
const STEADY_SECONDS = 0.35;
const DIRECTION_LIMIT = Math.cos(35 * Math.PI / 180);

export class RefinementMotion {
  active = false;
  steady = 0;
  x = 0;
  z = 0;

  reset() {
    this.active = false;
    this.steady = 0;
    this.x = 0;
    this.z = 0;
  }

  update(dx, dz, elapsed) {
    if (elapsed <= 0) return this.active;
    const length = Math.hypot(dx, dz);
    const speed = length / elapsed;
    if (speed < (this.active ? EXIT_SPEED : ENTER_SPEED)) {
      this.reset();
      return false;
    }
    const x = dx / length, z = dz / length;
    if (this.steady && x * this.x + z * this.z < DIRECTION_LIMIT) this.reset();
    const weight = this.steady ? Math.min(1, elapsed / STEADY_SECONDS) : 1;
    const nextX = this.x + (x - this.x) * weight;
    const nextZ = this.z + (z - this.z) * weight;
    const magnitude = Math.hypot(nextX, nextZ);
    this.x = nextX / magnitude;
    this.z = nextZ / magnitude;
    // One long frame must not be mistaken for a sustained heading.
    this.steady = Math.min(STEADY_SECONDS, this.steady + Math.min(elapsed, 0.1));
    this.active = this.steady >= STEADY_SECONDS;
    return this.active;
  }
}
