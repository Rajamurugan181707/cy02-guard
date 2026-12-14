import { useEffect, useRef } from "react";
import { still } from "./still.js";

// Small stable-fluids solver (Jos Stam) on a coarse grid; the browser smooths it when scaling up
const W = 112, H = 72, N = W * H;
const at = (x, y) => y * W + x;

function sample(f, x, y) {
  x = Math.min(Math.max(x, 0), W - 1.001); y = Math.min(Math.max(y, 0), H - 1.001);
  const i = x | 0, j = y | 0, a = x - i, b = y - j, k = at(i, j);
  return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + W] * (1 - a) + f[k + W + 1] * a) * b;
}

export default function Fluid() {
  const ref = useRef(null);
  useEffect(() => {
    const ctx = ref.current.getContext("2d");
    const image = ctx.createImageData(W, H);
    const fields = () => new Float32Array(N);
    let u = fields(), v = fields(), u2 = fields(), v2 = fields();
    let dye = [fields(), fields(), fields()], dye2 = [fields(), fields(), fields()];
    const p = fields(), div = fields();
    const inks = [[0.03, 0.6, 0.45], [0.85, 0.6, 0.18], [0.02, 0.42, 0.5]];
    let frame, t = 0, last = null;

    function splat(x, y, du, dv, ink, amount) {
      for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
        const cx = (x | 0) + i, cy = (y | 0) + j;
        if (cx < 1 || cy < 1 || cx >= W - 1 || cy >= H - 1) continue;
        const f = Math.exp(-(i * i + j * j) / 8), k = at(cx, cy);
        u[k] += du * f; v[k] += dv * f;
        dye.forEach((d, c) => { d[k] = Math.min(d[k] + ink[c] * amount * f, 1.2); });
      }
    }
    function project() {
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k = at(x, y);
        div[k] = -0.5 * (u[k + 1] - u[k - 1] + v[k + W] - v[k - W]); p[k] = 0;
      }
      for (let n = 0; n < 14; n++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k = at(x, y);
        p[k] = (div[k] + p[k - 1] + p[k + 1] + p[k - W] + p[k + W]) / 4;
      }
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k = at(x, y);
        u[k] -= 0.5 * (p[k + 1] - p[k - 1]); v[k] -= 0.5 * (p[k + W] - p[k - W]);
      }
    }
    function step() {
      t += 0.012;
      inks.forEach((ink, n) => {
        const a = t + (n * Math.PI * 2) / 3;
        splat(W / 2 + Math.cos(a) * W * 0.36, H / 2 + Math.sin(a * 1.7) * H * 0.34,
          -Math.sin(a) * 0.22, Math.cos(a * 1.7) * 0.22, ink, 0.09);
      });
      project();
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const k = at(x, y), sx = x - u[k], sy = y - v[k];
        u2[k] = sample(u, sx, sy) * 0.99; v2[k] = sample(v, sx, sy) * 0.99;
        for (let c = 0; c < 3; c++) dye2[c][k] = sample(dye[c], sx, sy) * 0.985;
      }
      [u, u2, v, v2, dye, dye2] = [u2, u, v2, v, dye2, dye];
    }
    function draw() {
      for (let k = 0; k < N; k++) {
        const r = dye[0][k], g = dye[1][k], b = dye[2][k], top = Math.max(r, g, b, 0.001);
        image.data.set([(r / top) * 255, (g / top) * 255, (b / top) * 255, Math.min(top * 130, 115)], k * 4);
      }
      ctx.putImageData(image, 0, 0);
    }
    function loop() { step(); draw(); frame = requestAnimationFrame(loop); }
    function move(e) {
      const x = (e.clientX / innerWidth) * W, y = (e.clientY / innerHeight) * H;
      if (last) splat(x, y, (x - last[0]) * 0.5, (y - last[1]) * 0.5, inks[((t * 4) | 0) % 3], 0.25);
      last = [x, y];
    }
    if (still) { for (let i = 0; i < 90; i++) step(); draw(); }
    else { addEventListener("pointermove", move); loop(); }
    return () => { cancelAnimationFrame(frame); removeEventListener("pointermove", move); };
  }, []);
  return <canvas ref={ref} className="fluid" width={W} height={H} aria-hidden="true" />;
}
