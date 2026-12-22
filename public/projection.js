// Albers USA (lower 48) projection, dependency-free.
// Matches d3.geoAlbersUsa().scale(1300).translate([487.5, 305]) — the projection us-atlas uses for its
// pre-projected 975x610 maps — so account lat/lng pins land on the same coordinate space as the state paths
// in public/us-map.json. scripts/build-map.mjs asserts this against d3-geo on every build.

export const VIEWBOX = { width: 975, height: 610 };

const RAD = Math.PI / 180;
const SCALE = 1300;
const TRANSLATE = [487.5, 305];
const PARALLELS = [29.5 * RAD, 45.5 * RAD];
const ROTATE_LNG = -96; // rotate([96, 0])
const CENTER = [-0.6 * RAD, 38.7 * RAD]; // post-rotation centre

const n = (Math.sin(PARALLELS[0]) + Math.sin(PARALLELS[1])) / 2;
const C = Math.cos(PARALLELS[0]) ** 2 + 2 * n * Math.sin(PARALLELS[0]);
const r0 = Math.sqrt(C) / n;

function raw(lambda, phi) {
  const r = Math.sqrt(C - 2 * n * Math.sin(phi)) / n;
  return [r * Math.sin(lambda * n), r0 - r * Math.cos(lambda * n)];
}
const [cx, cy] = raw(CENTER[0], CENTER[1]);

/** Project a lat/lng (degrees) to [x, y] in the 975x610 SVG viewBox. Valid for the contiguous US. */
export function project(lat, lng) {
  const [x, y] = raw((lng - ROTATE_LNG) * RAD, lat * RAD);
  return [TRANSLATE[0] + SCALE * (x - cx), TRANSLATE[1] - SCALE * (y - cy)];
}
