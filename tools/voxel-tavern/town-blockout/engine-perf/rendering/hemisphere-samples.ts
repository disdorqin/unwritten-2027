/**
 * Deterministic hemisphere sampling helpers for offline AO baking. Pure math:
 * no three.js import, safe for the core dependency boundary.
 */

/** Van der Corput radical inverse in base 2 (bit reversal). */
export function radicalInverse2(index: number): number {
  let bits = index >>> 0;
  bits = ((bits << 16) | (bits >>> 16)) >>> 0;
  bits = (((bits & 0x55555555) << 1) | ((bits & 0xaaaaaaaa) >>> 1)) >>> 0;
  bits = (((bits & 0x33333333) << 2) | ((bits & 0xcccccccc) >>> 2)) >>> 0;
  bits = (((bits & 0x0f0f0f0f) << 4) | ((bits & 0xf0f0f0f0) >>> 4)) >>> 0;
  bits = (((bits & 0x00ff00ff) << 8) | ((bits & 0xff00ff00) >>> 8)) >>> 0;
  return bits * 2.3283064365386963e-10;
}

/**
 * Cosine-weighted hemisphere directions around +Y, deterministic Hammersley
 * sequence. Returns a flat Float32Array of 3*count components.
 */
export function hemisphereSamples(count: number): Float32Array {
  if (!Number.isInteger(count) || count < 1) throw new Error('hemisphereSamples: count must be a positive integer');
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const u1 = (i + 0.5) / count;
    const u2 = radicalInverse2(i + 1);
    const r = Math.sqrt(u1);
    const phi = 2 * Math.PI * u2;
    out[i * 3] = r * Math.cos(phi);
    out[i * 3 + 1] = Math.sqrt(Math.max(0, 1 - u1));
    out[i * 3 + 2] = r * Math.sin(phi);
  }
  return out;
}

export interface OrthonormalBasis {
  readonly tx: number;
  readonly ty: number;
  readonly tz: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
}

/**
 * Builds a tangent basis (tangent + bitangent) for a unit normal. Uses the
 * smallest axis to avoid a degenerate cross product, so it is deterministic
 * for any input normal.
 */
export function orthonormalBasis(nx: number, ny: number, nz: number): OrthonormalBasis {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  let tx: number;
  let ty: number;
  let tz: number;
  if (ax <= ay && ax <= az) {
    tx = 0;
    ty = -nz;
    tz = ny;
  } else if (ay <= ax && ay <= az) {
    tx = nz;
    ty = 0;
    tz = -nx;
  } else {
    tx = -ny;
    ty = nx;
    tz = 0;
  }
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl;
  ty /= tl;
  tz /= tl;
  const bx = ny * tz - nz * ty;
  const by = nz * tx - nx * tz;
  const bz = nx * ty - ny * tx;
  const bl = Math.hypot(bx, by, bz) || 1;
  return {tx, ty, tz, bx: bx / bl, by: by / bl, bz: bz / bl};
}

/** Rotates a +Y hemisphere sample into the basis frame around the normal. */
export function rotateSample(
  basis: OrthonormalBasis,
  sx: number,
  sy: number,
  sz: number,
  nx: number,
  ny: number,
  nz: number,
  out: Float32Array,
  offset: number,
): void {
  out[offset] = basis.tx * sx + basis.bx * sz + nx * sy;
  out[offset + 1] = basis.ty * sx + basis.by * sz + ny * sy;
  out[offset + 2] = basis.tz * sx + basis.bz * sz + nz * sy;
}
