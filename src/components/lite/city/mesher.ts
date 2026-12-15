import { BufferGeometry, Color, Float32BufferAttribute } from "three";

type V3 = [number, number, number];

/**
 * Builds one merged geometry out of many boxes, with a colour per vertex. The whole city's scenery
 * is a handful of these, so it draws in a handful of calls however many buildings there are.
 */
export class Mesher {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private color = new Color();

  /** A four-cornered face, corners counter-clockwise as seen from outside. */
  quad(a: V3, b: V3, c: V3, d: V3, normal: V3, hex: number, u = 0, v = 0) {
    const base = this.positions.length / 3;
    this.color.set(hex);
    const corners: [V3, number, number][] = [
      [a, 0, 0],
      [b, u, 0],
      [c, u, v],
      [d, 0, v],
    ];
    for (const [p, cu, cv] of corners) {
      this.positions.push(...p);
      this.normals.push(...normal);
      this.uvs.push(cu, cv);
      this.colors.push(this.color.r, this.color.g, this.color.b);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** The four upright faces of a box. With tiles given, the texture repeats a whole number of times across each face. */
  walls(cx: number, y0: number, cz: number, w: number, h: number, d: number, hex: number, tileU = 0, tileV = 0) {
    const [x0, x1, z0, z1, y1] = [cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, y0 + h];
    const across = (len: number) => (tileU ? Math.max(1, Math.round(len / tileU)) : 0);
    const up = tileV ? h / tileV : 0;
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], hex, across(d), up);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], hex, across(w), up);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], hex, across(d), up);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], hex, across(w), up);
  }

  /** The top face of a box. */
  top(cx: number, y: number, cz: number, w: number, d: number, hex: number) {
    const [x0, x1, z0, z1] = [cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2];
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], hex);
  }

  /** A plain box sitting on `y0`: sides and top. */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, hex: number, topHex = hex) {
    this.walls(cx, y0, cz, w, h, d, hex);
    this.top(cx, y0 + h, cz, w, d, topHex);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    g.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}
