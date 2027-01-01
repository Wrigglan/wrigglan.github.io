const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const E = Math.sqrt(E2);

function m(phi) {
  const s = Math.sin(phi);
  return Math.cos(phi) / Math.sqrt(1 - E2 * s * s);
}

function t(phi) {
  const s = Math.sin(phi);
  return Math.tan(Math.PI / 4 - phi / 2) / ((1 - E * s) / (1 + E * s)) ** (E / 2);
}

export function skapaLcc(blad) {
  const p1 = (blad.lat1 * Math.PI) / 180;
  const p2 = (blad.lat2 * Math.PI) / 180;
  const p0 = (blad.lat0 * Math.PI) / 180;
  const l0 = (blad.lon0 * Math.PI) / 180;
  const m1 = m(p1);
  const m2 = m(p2);
  const t1 = t(p1);
  const t2 = t(p2);
  const n = Math.abs(p1 - p2) < 1e-12 ? Math.sin(p1) : Math.log(m1 / m2) / Math.log(t1 / t2);
  const ff = m1 / (n * t1 ** n);
  const rho0 = A * ff * t(p0) ** n;
  return {
    fram(lat, lon) {
      const phi = (lat * Math.PI) / 180;
      const lambda = (lon * Math.PI) / 180;
      const rho = A * ff * t(phi) ** n;
      const theta = n * (lambda - l0);
      return { x: rho * Math.sin(theta), y: rho0 - rho * Math.cos(theta) };
    },
  };
}

export function tillProcent(punkt, blad) {
  const proj = skapaLcc(blad);
  const p = proj.fram(punkt.lat, punkt.lon);
  return {
    x: ((p.x - blad.xmin) / (blad.xmax - blad.xmin)) * 100,
    y: ((blad.ymax - p.y) / (blad.ymax - blad.ymin)) * 100,
  };
}
