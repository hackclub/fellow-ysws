import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import type { FacadeStyle } from "@/lib/lite/city/layout";

/** One texture tile is this wide in the world and one storey tall. */
export const TILE_U = 2.5;

const W = 256;
const H = 128;

/**
 * Draws one storey of a facade: the wall is white so the building's own tint shows through, and the
 * glass is drawn in. Four kinds, after the office blocks in the reference: ribbon windows, punched
 * windows, a glass curtain wall and dark glass.
 */
function draw(style: FacadeStyle): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const glass = (x: number, y: number, w: number, h: number, top: string, bottom: string) => {
    const fill = g.createLinearGradient(0, y, 0, y + h);
    fill.addColorStop(0, top);
    fill.addColorStop(1, bottom);
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
    // A soft diagonal reflection, the same in every pane.
    g.fillStyle = "rgba(255,255,255,0.16)";
    g.beginPath();
    g.moveTo(x, y + h);
    g.lineTo(x + w * 0.45, y);
    g.lineTo(x + w * 0.7, y);
    g.lineTo(x + w * 0.2, y + h);
    g.fill();
  };

  if (style === 0) {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, W, H);
    glass(0, 30, W, 62, "#6f95b5", "#9cbdd6");
    g.fillStyle = "rgba(40,50,60,0.35)";
    g.fillRect(0, 92, W, 3);
    g.fillStyle = "#f4f4f2";
    for (let x = 0; x < W; x += W / 4) g.fillRect(x - 2, 30, 4, 62);
    g.fillStyle = "rgba(0,0,0,0.07)";
    g.fillRect(0, 0, W, 5);
  } else if (style === 1) {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, W, H);
    for (let n = 0; n < 3; n++) {
      const x = 18 + n * (W / 3);
      g.fillStyle = "rgba(0,0,0,0.16)";
      g.fillRect(x - 3, 25, 54, 78);
      glass(x, 28, 48, 72, "#4f6f8a", "#7b9bb5");
      g.fillStyle = "#e9e9e6";
      g.fillRect(x + 22, 28, 3, 72);
    }
    g.fillStyle = "rgba(0,0,0,0.06)";
    g.fillRect(0, 0, W, 4);
  } else if (style === 2) {
    glass(0, 0, W, H, "#7fa6c4", "#aacbe0");
    g.fillStyle = "rgba(255,255,255,0.75)";
    for (let x = 0; x < W; x += W / 4) g.fillRect(x - 1.5, 0, 3, H);
    g.fillRect(0, 0, W, 4);
    g.fillStyle = "rgba(30,50,70,0.28)";
    g.fillRect(0, 4, W, 16);
  } else {
    glass(0, 0, W, H, "#4a6379", "#6d8799");
    g.fillStyle = "rgba(190,215,235,0.4)";
    for (let x = 0; x < W; x += W / 5) g.fillRect(x - 1, 0, 2, H);
    g.fillRect(0, 0, W, 3);
  }
  return canvas;
}

export function facadeTexture(style: FacadeStyle): CanvasTexture {
  const texture = new CanvasTexture(draw(style));
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
