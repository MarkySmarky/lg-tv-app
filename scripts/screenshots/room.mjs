// Puts a real screen of the app on the TV in a rendered room, and its light on the room around it.
// A room is two pictures of the same view (made by blender/room.py): `base`, with the TV off, and `glow`, with
// nothing but a white TV for light. Light adds up, so base + glow × the screen's colour is the room with
// that screen on, in any colour, without rendering it again.

const BRIGHTEST = 4;                     // the value 255 in a room picture: a lamp is brighter than white
const GAMMA = 2.2;
/** A room picture's byte as light: blender/room.py writes them. */
export const decode = (byte) => BRIGHTEST * (byte / 255) ** GAMMA;

const toLight = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** GAMMA);
const roomLight = Float32Array.from({ length: 256 }, (_, i) => decode(i));
const toByte = (light) => Math.round(255 * Math.min(1, Math.max(0, light)) ** (1 / GAMMA));
// Light as a camera shows it: highlights roll off softly instead of clipping (the ACES curve, as fitted by Narkowicz).
const film = (x) => (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);

/** For a quadrilateral [top left, top right, bottom right, bottom left], a function from a point in the picture to its place on the TV, 0 to 1. */
export function onto([a, b, c, d]) {
  const [dx1, dy1, dx2, dy2] = [b[0] - c[0], b[1] - c[1], d[0] - c[0], d[1] - c[1]];
  const [sx, sy] = [a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]];
  const det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  // From the unit square to the picture: the rows of a 3 × 3 matrix. Its inverse goes the other way.
  const m = [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h, 1];
  const inverse = [
    m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4],
    m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5],
    m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3],
  ];
  return (x, y) => {
    const w = inverse[6] * x + inverse[7] * y + inverse[8];
    return [(inverse[0] * x + inverse[1] * y + inverse[2]) / w, (inverse[3] * x + inverse[4] * y + inverse[5]) / w];
  };
}

// The mean light of the screen's left, middle and right third.
function thirds(screen) {
  const sum = [0, 1, 2].map(() => [0, 0, 0, 0]);
  for (let i = 0; i < screen.width * screen.height; i++) {
    const part = sum[Math.floor((i % screen.width) / screen.width * 3)];
    for (let c = 0; c < 3; c++) part[c] += toLight[screen.data[i * 3 + c]];
    part[3]++;
  }
  return sum.map((s) => s.slice(0, 3).map((v) => v / s[3]));
}

/**
 * The room with the screen on its TV. Pictures are { width, height, data } with three bytes a pixel.
 * `power` is how bright the TV is in the room, `exposure` how bright the photo is.
 */
export function light({ base, glow, corners, power = 1, exposure = 1 }, screen) {
  const { width, height } = base, data = Buffer.alloc(width * height * 3), sides = thirds(screen), place = onto(corners);
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const [left, right, top, bottom] = [Math.min(...xs) - 4, Math.max(...xs) + 4, Math.min(...ys) - 4, Math.max(...ys) + 4];
  // The colour of the TV's light in each column: its own side of the screen, softly mixed.
  const tint = Array.from({ length: width }, (_, x) => {
    const at = 2 * Math.min(1, Math.max(0, (x - left) / (right - left))), i = Math.min(1, Math.floor(at));
    return [0, 1, 2].map((c) => power * (0.6 * (sides[i][c] * (1 - at + i) + sides[i + 1][c] * (at - i)) + 0.4 * (sides[0][c] + sides[1][c] + sides[2][c]) / 3));
  });
  // Around the TV, 2.5 pixels in which the white screen of `glow` bleeds into the frame.
  const edgeU = 2.5 / Math.hypot(corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]);
  const edgeV = 2.5 / Math.hypot(corners[3][0] - corners[0][0], corners[3][1] - corners[0][1]);
  const FINE = 5;                        // samples across a pixel: the screen is larger than the TV in the picture
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3, tv = [0, 0, 0];
      let covered = 0, edge = false;
      if (x > left && x < right && y > top && y < bottom) {
        const [cu, cv] = place(x + 0.5, y + 0.5);
        edge = cu > -edgeU && cu < 1 + edgeU && cv > -edgeV && cv < 1 + edgeV;
        for (let s = 0; s < FINE * FINE; s++) {
          const [u, v] = place(x + ((s % FINE) + 0.5) / FINE, y + (Math.floor(s / FINE) + 0.5) / FINE);
          if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
          const from = (Math.floor(v * screen.height) * screen.width + Math.floor(u * screen.width)) * 3;
          for (let c = 0; c < 3; c++) tv[c] += toLight[screen.data[from + c]];
          covered++;
        }
      }
      const part = covered / (FINE * FINE);
      for (let c = 0; c < 3; c++) {
        const room = part === 1 ? 0 : film(exposure * (roomLight[base.data[i + c]] + (edge ? 0 : roomLight[glow.data[i + c]] * tint[x][c])));
        data[i + c] = toByte(room * (1 - part) + tv[c] / (FINE * FINE));
      }
    }
  }
  return { width, height, data };
}
