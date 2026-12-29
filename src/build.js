import * as THREE from 'three';

/* Accumulates quads into one BufferGeometry so the whole city is a handful of draw calls. */
export class Builder {
  constructor(){
    this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.v = 0;
  }
  quad(a, b, c, d, uv, col){
    // a,b,c,d counter-clockwise seen from the front; uv = [u0,v0, u1,v1, u2,v2, u3,v3]
    const ax = a[0], ay = a[1], az = a[2];
    const ux = b[0] - ax, uy = b[1] - ay, uz = b[2] - az;
    const vx = d[0] - ax, vy = d[1] - ay, vz = d[2] - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const base = this.v;
    const pts = [a, b, c, d];
    for (let k = 0; k < 4; k++){
      this.p.push(pts[k][0], pts[k][1], pts[k][2]);
      this.n.push(nx, ny, nz);
      this.c.push(col[0], col[1], col[2]);
    }
    this.u.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5], uv[6], uv[7]);
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.v += 4;
  }
  /* axis-aligned box.
     opt.cell = [u0, vBottom, u1, vTop] atlas cell in uv space (vBottom < vTop)
     opt.su / opt.sv = world metres per texture tile when no cell is given */
  box(cx, cy, cz, w, h, d, col, opt = {}){
    const hx = w / 2, hy = h / 2, hz = d / 2;
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
    const cell = opt.cell;
    const su = opt.su || 3.2, sv = opt.sv || 3.0;
    const faces = [
      { p: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], len: d, hgt: h }, // +X
      { p: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], len: d, hgt: h }, // -X
      { p: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], len: w, hgt: h }, // +Z
      { p: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], len: w, hgt: h }  // -Z
    ];
    for (const f of faces){
      let uv;
      if (cell){
        uv = [cell[0], cell[1], cell[2], cell[1], cell[2], cell[3], cell[0], cell[3]];
      } else {
        const U = f.len / su, V = f.hgt / sv;
        uv = [0, 0, U, 0, U, V, 0, V];
      }
      this.quad(f.p[0], f.p[1], f.p[2], f.p[3], uv, col);
    }
    if (!opt.noTop){
      const U = opt.cell ? 1 : w / su, V = opt.cell ? 1 : d / sv;
      const uv = opt.cell
        ? [cell[0], cell[1], cell[2], cell[1], cell[2], cell[3], cell[0], cell[3]]
        : [0, 0, U, 0, U, V, 0, V];
      this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], uv, opt.topCol || col);
    }
    if (opt.bottom){
      const U = opt.cell ? 1 : w / su, V = opt.cell ? 1 : d / sv;
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, 0, U, 0, U, V, 0, V], col);
    }
  }
  tri(a, b, c, uv, col){
    const ax = a[0], ay = a[1], az = a[2];
    const ux = b[0] - ax, uy = b[1] - ay, uz = b[2] - az;
    const vx = c[0] - ax, vy = c[1] - ay, vz = c[2] - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const base = this.v;
    for (const pt of [a, b, c]){
      this.p.push(pt[0], pt[1], pt[2]);
      this.n.push(nx, ny, nz);
      this.c.push(col[0], col[1], col[2]);
    }
    this.u.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]);
    this.i.push(base, base + 1, base + 2);
    this.v += 3;
  }
  /* tapered n-gon prism standing on y */
  prism(cx, cy, cz, r0, r1, h, sides, col, rot = 0, capCol){
    const y0 = cy, y1 = cy + h;
    for (let i = 0; i < sides; i++){
      const a0 = rot + i / sides * Math.PI * 2, a1 = rot + (i + 1) / sides * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0];
      const p1 = [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0];
      const p2 = [cx + Math.cos(a1) * r1, y1, cz + Math.sin(a1) * r1];
      const p3 = [cx + Math.cos(a0) * r1, y1, cz + Math.sin(a0) * r1];
      this.quad(p0, p1, p2, p3, [0, 1, 1, 1, 1, 0, 0, 0], col);
    }
    if (capCol){
      for (let i = 0; i < sides; i++){
        const a0 = rot + i / sides * Math.PI * 2, a1 = rot + (i + 1) / sides * Math.PI * 2;
        this.quad(
          [cx, y1, cz],
          [cx + Math.cos(a0) * r1, y1, cz + Math.sin(a0) * r1],
          [cx + Math.cos(a1) * r1, y1, cz + Math.sin(a1) * r1],
          [cx, y1, cz],
          [0, 0, 1, 0, 1, 1, 0, 1], capCol);
      }
    }
  }
  build(){
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
  get empty(){ return this.v === 0; }
}

export const C = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
