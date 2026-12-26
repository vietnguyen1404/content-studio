// Gỡ ngôi sao 4 cánh Google Flow đóng lên clip dọc. Đo trên 64 clip Flow thật: luôn cùng chỗ, cùng cỡ, màu trắng, độ mờ ~0,295,
// nên tính ngược được hình bên dưới ở từng khung hình (kể cả khi nền chuyển động). Không đụng tới SynthID.

import { setImmediate } from 'node:timers/promises';

/** Ô quanh ngôi sao trên clip 1080×1920; ngôi sao nằm chính giữa ô. */
export const STAR_ROI = { width: 1080, height: 1920, x: 840, y: 1680, size: 120 } as const;

const S = STAR_ROI.size;
const FRAME_BYTES = (S * S * 3) / 2; // yuv420p
const CENTER = (S - 1) / 2, RADIUS = 41, POWER = 0.64, ALPHA = 0.295;
const WHITE = [235, 128, 128];

const inStar = (x: number, y: number) =>
  (Math.abs(x - CENTER) / RADIUS) ** POWER + (Math.abs(y - CENTER) / RADIUS) ** POWER < 1;

type Fill = { at: number; from: number[]; weight: number[] };
/** `whole`: cả ngôi sao và rìa rộng hơn một chút, vì sao dính sẵn trong ảnh khung đầu thường to hơn sao chuẩn. */
type Plane = { n: number; offset: number; white: number; star: boolean[]; isEdge: boolean[]; isWhole: boolean[]; core: number[]; edge: Fill[]; whole: Fill[]; around: number[] };

/** Hướng vân nền (thớ gỗ, đường gạch); `strength` 0 = không có hướng rõ, 1 = chỉ một hướng. */
type Grain = { cos: number; sin: number; strength: number };

/** Trung bình có trọng số các điểm sạch gần nhất, tính sẵn một lần cho mọi khung hình. Có `grain` thì ưu tiên điểm nằm dọc theo vân. */
function fills(holes: number[], known: (i: number) => boolean, n: number, grain: Grain = { cos: 1, sin: 0, strength: 0 }): Fill[] {
  const across = 1 + 400 * grain.strength ** 2;
  return holes.map((at) => {
    const x = at % n, y = Math.floor(at / n);
    for (let r = grain.strength > 0.3 ? 24 : 4; ; r += 2) { // luôn dừng: ngoài ngôi sao luôn có điểm sạch
      const from: number[] = [], weight: number[] = [];
      for (let v = Math.max(0, y - r); v <= Math.min(n - 1, y + r); v++) {
        for (let u = Math.max(0, x - r); u <= Math.min(n - 1, x + r); u++) {
          if (!known(v * n + u)) continue;
          const a = (u - x) * grain.cos + (v - y) * grain.sin, b = (v - y) * grain.cos - (u - x) * grain.sin;
          from.push(v * n + u);
          weight.push(1 / (a * a + across * b * b) ** 2);
        }
      }
      if (from.length < 6) continue;
      const sum = weight.reduce((a, b) => a + b, 0);
      return { at, from, weight: weight.map((w) => w / sum) };
    }
  });
}

function plane(offset: number, n: number, white: number): Plane {
  const step = S / n, band = Math.max(1, Math.round((2 * n) / S));
  const star = Array.from({ length: n * n }, (_, i) =>
    inStar((i % n) * step + (step - 1) / 2, Math.floor(i / n) * step + (step - 1) / 2));
  // Viền sao bị làm nét/nén nên không tính ngược chính xác được: coi là lỗ và nối từ hai bên.
  const near = (i: number, r: number, hit: (j: number) => boolean) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = (i % n) + dx, y = Math.floor(i / n) + dy;
      if (x >= 0 && y >= 0 && x < n && y < n && hit(y * n + x)) return true;
    }
    return false;
  };
  const isEdge = star.map((v, i) => near(i, band, (j) => star[j] !== v));
  const isWhole = star.map((_, i) => near(i, band * 3, (j) => star[j]));
  const all = star.map((_, i) => i);
  return {
    n, offset, white, star, isEdge, isWhole,
    core: all.filter((i) => star[i] && !isEdge[i]),
    edge: fills(all.filter((i) => isEdge[i]), (i) => !isEdge[i], n),
    whole: fills(all.filter((i) => isWhole[i]), (i) => !isWhole[i], n),
    around: all.filter((i) => !isWhole[i] && near(i, band * 6, (j) => star[j])),
  };
}

const PLANES = [plane(0, S, WHITE[0]), plane(S * S, S / 2, WHITE[1]), plane((S * S * 5) / 4, S / 2, WHITE[2])];

/** Các cặp điểm ngay trong / ngay ngoài viền sao, dùng để đo độ đậm. */
const PAIRS = Array.from({ length: 160 }, (_, k) => (k + 0.5) * (Math.PI / 80)).flatMap((t) => {
  const c = Math.cos(t), s = Math.sin(t);
  const r = RADIUS / (Math.abs(c) ** POWER + Math.abs(s) ** POWER) ** (1 / POWER);
  if (Math.min(Math.abs(c), Math.abs(s)) < 0.2) return []; // bỏ 4 đầu nhọn quá mảnh
  const at = (d: number) => Math.round(CENTER + (r + d) * s) * S + Math.round(CENTER + (r + d) * c);
  return [[at(-5), at(5)]];
});

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

/** Độ đậm của lớp trắng hình sao trong một khung hình; 0 nếu viền không sáng lên đều quanh sao. */
function starOpacity(frame: Uint8Array): number {
  const steps = PAIRS.filter(([, o]) => frame[o] < 220).map(([i, o]) => (frame[i] - frame[o]) / (WHITE[0] - frame[o]));
  if (steps.length < PAIRS.length / 2 || steps.filter((v) => v > 0.05).length < steps.length * 0.8) return 0;
  return median(steps);
}

const clamp = (v: number) => Math.min(255, Math.max(0, Math.round(v)));

/** Lấp các lỗ từ điểm sạch xung quanh. */
function fill(px: Uint8Array | Float32Array, holes: Fill[]) {
  const values = holes.map((h) => h.from.reduce((sum, j, k) => sum + px[j] * h.weight[k], 0));
  holes.forEach((h, k) => { px[h.at] = px instanceof Uint8Array ? clamp(values[k]) : values[k]; });
}

/** Lấp lỗ theo hướng vân. Nền không có hướng (thảm) thì nối sẽ bị mịn, nên cộng thêm chi tiết của vùng sạch ngay phía ngoài. */
function fillTextured(px: Uint8Array, holes: number[], known: (i: number) => boolean, n: number, grain: Grain) {
  const stencils = fills(holes, known, n, grain), shift = Math.round(n * 0.12);
  const detail = stencils.map(({ at, from, weight }) => {
    if (grain.strength > 0.3) return 0;
    const move = (at % n < n / 2 ? -shift : shift) + (at < (n * n) / 2 ? -shift : shift) * n;
    const inside = (i: number) => i + move >= 0 && i + move < n * n && Math.abs(((i + move) % n) - (i % n)) === shift && known(i + move);
    return inside(at) && from.every(inside) ? px[at + move] - from.reduce((sum, j, k) => sum + px[j + move] * weight[k], 0) : 0;
  });
  fill(px, stencils);
  stencils.forEach(({ at }, k) => { px[at] = clamp(px[at] + detail[k]); });
}

/** Gỡ sao trong một khung hình, không cần khung hình khác. */
function unblend(frame: Uint8Array, alpha: number) {
  for (const p of PLANES) {
    const px = frame.subarray(p.offset);
    // Sao gần như đục thì không còn gì để tính ngược; kênh màu của sao nhiều lớp thì tính ngược bị ám màu.
    if (alpha === 1 || (alpha !== ALPHA && p !== PLANES[0])) { fill(px, p.whole); continue; }
    for (const i of p.core) px[i] = clamp((px[i] - alpha * p.white) / (1 - alpha));
    fill(px, p.edge);
  }
}

/** Nội suy Catmull-Rom tại (x, y): dịch hình lẻ pixel mà không bị mềm đi. */
function sample(px: ArrayLike<number>, n: number, x: number, y: number) {
  const x0 = Math.floor(x), y0 = Math.floor(y), t = x - x0, u = y - y0;
  const a = ((2 - t) * t - 1) * t / 2, b = ((3 * t - 5) * t * t + 2) / 2, c = ((4 - 3 * t) * t + 1) * t / 2, d = (t - 1) * t * t / 2;
  const max = n - 1, i0 = Math.min(max, Math.max(0, x0 - 1)), i1 = Math.min(max, Math.max(0, x0));
  const i2 = Math.min(max, Math.max(0, x0 + 1)), i3 = Math.min(max, Math.max(0, x0 + 2));
  const row = (y1: number) => {
    const r = Math.min(max, Math.max(0, y1)) * n;
    return a * px[r + i0] + b * px[r + i1] + c * px[r + i2] + d * px[r + i3];
  };
  return ((2 - u) * u - 1) * u / 2 * row(y0 - 1) + ((3 * u - 5) * u * u + 2) / 2 * row(y0)
    + ((4 - 3 * u) * u + 1) * u / 2 * row(y0 + 1) + (u - 1) * u * u / 2 * row(y0 + 2);
}

/** Khung hình ≈ gain × nền(x + dx, y + dy) + bias. `error`: sai số trung bình; `outliers`: tỉ lệ điểm không khớp (có vật che). */
type Pose = { dx: number; dy: number; gain: number; bias: number; error: number; outliers: number; contrast: number };

/** Sáng cỡ này là phần sao trắng dư (sao to hơn chuẩn, sao thứ hai), không phải nền: bỏ qua khi căn khớp. */
const GLARE = 222;

/** Một phần ba số điểm quanh sao là đủ để căn khớp. */
const ANCHORS = PLANES[0].around.filter((_, k) => k % 3 === 0);

/** Căn nền `ref` khớp với khung hình (Gauss-Newton trên vùng quanh sao): sàn trong clip Flow hay rung nhẹ cỡ 1 px. */
function register(ref: ArrayLike<number>, frame: Uint8Array): Pose {
  const { n } = PLANES[0];
  // Nền càng tương phản (thảm, gạch) thì lệch nhỏ cũng tạo sai số lớn, nên ngưỡng "có vật che" tăng theo.
  const level = ANCHORS.reduce((sum, i) => sum + ref[i], 0) / ANCHORS.length;
  const contrast = ANCHORS.reduce((sum, i) => sum + Math.abs(ref[i] - level), 0) / ANCHORS.length;
  const tolerance = 20 + 1.2 * contrast;
  const pose: Pose = { dx: 0, dy: 0, gain: 1, bias: 0, error: 0, outliers: 0, contrast };
  for (let step = 0; step < 6; step++) {
    const A = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]);
    let sum = 0, bad = 0;
    for (const i of ANCHORS) {
      const x = (i % n) + pose.dx, y = Math.floor(i / n) + pose.dy;
      const v = sample(ref, n, x, y), e = frame[i] - pose.gain * v - pose.bias;
      if ((frame[i] > GLARE) !== (v > GLARE)) continue;
      sum += Math.abs(e);
      if (Math.abs(e) > tolerance) { bad++; continue; }
      const J = [
        pose.gain * (sample(ref, n, x + 0.5, y) - sample(ref, n, x - 0.5, y)),
        pose.gain * (sample(ref, n, x, y + 0.5) - sample(ref, n, x, y - 0.5)), v, 1];
      for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a][b] += J[a] * J[b]; A[a][4] += J[a] * e; }
    }
    pose.error = sum / ANCHORS.length;
    pose.outliers = bad / ANCHORS.length;
    if (step === 5) break;
    // Nền trơn thì không đo được độ dịch: hệ số nhỏ này giữ cho độ dịch bằng 0 và gain bằng 1.
    A[0][0] += 200; A[1][1] += 200; A[2][2] += 2e4; A[2][4] += 2e4 * (1 - pose.gain); A[3][3] += 1e-3;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      if (a === b) continue;
      const k = A[b][a] / A[a][a];
      for (let c = a; c < 5; c++) A[b][c] -= k * A[a][c];
    }
    const d = A.map((row, a) => row[4] / row[a]);
    pose.dx = Math.min(3, Math.max(-3, pose.dx + d[0]));
    pose.dy = Math.min(3, Math.max(-3, pose.dy + d[1]));
    pose.gain = Math.min(1.5, Math.max(0.4, pose.gain + d[2]));
    pose.bias += d[3];
  }
  return pose;
}

function grainOf(px: ArrayLike<number>, { n, around }: Plane): Grain {
  let xx = 0, yy = 0, xy = 0;
  for (const i of around) {
    const gx = px[i + 1] - px[i - 1], gy = px[i + n] - px[i - n];
    xx += gx * gx; yy += gy * gy; xy += gx * gy;
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2 + Math.PI / 2;
  return { cos: Math.cos(angle), sin: Math.sin(angle), strength: Math.hypot(xx - yy, 2 * xy) / (xx + yy + 1e-6) };
}

/** Khớp nền: hầu hết điểm quanh sao trùng với nền, và sai số nhỏ hẳn so với độ tương phản (nền trôi đi thì không đạt, hoặc chạm giới hạn dịch 3 px). */
const matches = (p: Pose, slack = 0.55) => Math.max(Math.abs(p.dx), Math.abs(p.dy)) < 2.9 && p.outliers < 0.08 && p.error < 4 + slack * p.contrast;

/** Lõi sao sau khi gỡ lớp chuẩn còn sáng hơn nền quanh sao bao nhiêu (0 = bằng nền, 1 = trắng hẳn). */
const CENTER_PIXELS = PLANES[0].core.filter((i) => Math.hypot((i % S) - CENTER, Math.floor(i / S) - CENTER) < 12);
function leftover(frame: Uint8Array, alpha: number) {
  const mean = (at: number[]) => at.reduce((sum, i) => sum + frame[i], 0) / at.length;
  const outside = median(PLANES[0].around.map((i) => frame[i])); // trung vị: giày đi ngang không làm lệch
  return ((mean(CENTER_PIXELS) - alpha * WHITE[0]) / (1 - alpha) - outside) / Math.max(20, WHITE[0] - outside);
}

const toAlpha = (a: number) => (a > 0.85 ? 1 : a > 0.4 ? a : ALPHA);

/** Độ đậm để gỡ sao ở từng khung hình: ALPHA = một lớp chuẩn, lớn hơn = nhiều lớp, 1 = coi như đục. */
function layerOpacity(frames: Uint8Array[], measured: number[]): number[] {
  const alphas = measured.map((_, t) => median(measured.slice(Math.max(0, t - 2), t + 3))).map(toAlpha);
  if (alphas.every((a) => a === ALPHA)) return alphas;
  // Ảnh khung đầu đã có sẵn ngôi sao: sao đó có thể nhỏ dần bên trong sao Flow, đo ở viền không thấy, nên kiểm tra cả lõi.
  const rest = frames.map((f, t) => (alphas[t] === 1 ? 1 : leftover(f, alphas[t])));
  const seen = rest.filter((_, t) => alphas[t] !== 1).sort((a, b) => a - b);
  const limit = Math.min(0.2, (seen[Math.floor(seen.length / 5)] ?? 0) + 0.1);
  return alphas.map((a, t) => (rest[t] > limit ? 1 : a));
}

/** Dựng một tấm nền sạch cho cả clip từ những khung hình khớp nhau nhất. Trả về null nếu máy quay di chuyển. */
function stillBackground(frames: Uint8Array[], alphas: number[]): Float32Array[] | null {
  const pick = (ok: (a: number) => boolean) => frames.flatMap((_, t) => (ok(alphas[t]) ? [t] : []));
  const usable = [pick((a) => a === ALPHA), pick((a) => a < 1), pick(() => true)].find((list) => list.length >= 5);
  if (!usable) return null;
  // Khung làm mốc có thể đang bị giày che: thử vài khung rải đều, chọn khung khớp với nhiều khung khác nhất.
  const spread = (count: number) => Array.from({ length: count }, (_, k) => usable[Math.floor(((k + 0.5) * usable.length) / count)]);
  const score = (b: number) => spread(12).filter((t) => matches(register(frames[b], frames[t]))).length;
  const base = frames[spread(5).map((t) => ({ t, n: score(t) })).sort((a, b) => b.n - a.n)[0].t];
  const poses = usable.map((t) => ({ t, pose: register(base, frames[t]) }));
  if (poses.filter(({ pose }) => matches(pose)).length < usable.length * 0.6) return null;
  const best = poses.filter(({ pose }) => matches(pose)).sort((a, b) => a.pose.error - b.pose.error).slice(0, 12)
    .map(({ t, pose }) => { const frame = frames[t].slice(); unblend(frame, alphas[t]); return { frame, pose, alpha: alphas[t] }; });

  let grain: Grain | undefined;
  return PLANES.map((p) => {
    const { n } = p, scale = n / S, out = new Float32Array(n * n), count = new Uint8Array(n * n);
    for (const { frame, pose, alpha } of best) {
      const px = frame.subarray(p.offset, p.offset + n * n);
      const known = (i: number) => !p.isWhole[i] || (alpha < 1 && p.star[i] && !p.isEdge[i]) || (alpha === ALPHA && !p.isEdge[i]);
      for (let i = 0; i < n * n; i++) {
        const x = (i % n) - pose.dx * scale, y = Math.floor(i / n) - pose.dy * scale;
        if (!known(Math.min(n - 1, Math.max(0, Math.round(y))) * n + Math.min(n - 1, Math.max(0, Math.round(x))))) continue;
        out[i] += sample(px, n, x, y); count[i]++;
      }
    }
    for (let i = 0; i < n * n; i++) if (count[i]) out[i] /= count[i];
    if (p === PLANES[0]) {
      // Bù phần lệch sáng còn sót giữa trong và ngoài sao.
      const pairs = PAIRS.filter(([i, o]) => count[i] && count[o]);
      if (pairs.length) { const lift = median(pairs.map(([i, o]) => out[o] - out[i])); for (const i of p.core) out[i] += lift; }
    }
    grain ??= grainOf(out, p);
    fill(out, fills(p.star.flatMap((_, i) => (count[i] ? [] : [i])), (i) => count[i] > 0, n, grain));
    return out;
  });
}

/** Vùng quanh sao chia ô 8×8 điểm sáng; chênh lệch sáng tối trung bình mỗi ô được trải êm vào trong ngôi sao. */
const LIGHT = PLANES.map((p) => {
  const size = (8 * p.n) / S, cells = new Map<string, number[]>();
  for (const i of p.around) {
    const key = `${Math.floor((i % p.n) / size)},${Math.floor(i / p.n / size)}`;
    cells.set(key, [...(cells.get(key) ?? []), i]);
  }
  const list = [...cells.values()];
  const centers = list.map((c) => [c.reduce((sum, i) => sum + (i % p.n), 0) / c.length, c.reduce((sum, i) => sum + Math.floor(i / p.n), 0) / c.length]);
  const weights = p.whole.map(({ at }) => {
    const w = centers.map(([x, y], c) => list[c].length / ((at % p.n - x) ** 2 + (Math.floor(at / p.n) - y) ** 2 + size * size / 4) ** 1.5);
    const sum = w.reduce((a, b) => a + b, 0);
    return w.map((v) => v / sum);
  });
  return { list, weights };
});

/** Đặt nền sạch vào chỗ ngôi sao: dịch, chỉnh độ nét và sáng tối theo đúng khung hình này. */
function paste(frame: Uint8Array, background: Float32Array[], pose: Pose) {
  PLANES.forEach((p, k) => {
    const { n } = p, scale = n / S, px = frame.subarray(p.offset), [gain, bias] = k === 0 ? [pose.gain, pose.bias] : [1, 0];
    const bg = (i: number) => bias + gain * sample(background[k], n, (i % n) + pose.dx * scale, Math.floor(i / n) + pose.dy * scale);
    const light = LIGHT[k].list.map((cell) => {
      const diffs = cell.map((i) => px[i] - bg(i)).filter((d) => Math.abs(d) < 25);
      return diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
    });
    p.whole.forEach(({ at }, m) => { px[at] = clamp(LIGHT[k].weights[m].reduce((sum, w, c) => sum + w * light[c], bg(at))); });
  });
}

/** `roi`: các khung hình yuv420p liên tiếp của ô STAR_ROI, được sửa tại chỗ. Trả về false (không sửa gì) nếu clip không có ngôi sao. */
export async function removeStar(roi: Uint8Array): Promise<boolean> {
  const frames = Array.from({ length: Math.floor(roi.length / FRAME_BYTES) }, (_, i) => roi.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES));
  const measured = frames.map(starOpacity);
  if (!frames.length || median(measured) < 0.15) return false;
  const alphas = layerOpacity(frames, measured);
  const background = stillBackground(frames, alphas);
  const poses: (Pose | null)[] = [];
  for (const frame of frames) {
    const pose = background && register(background[0], frame);
    poses.push(pose && matches(pose, 0.65) ? pose : null);
    await setImmediate(); // nhường cho giao diện: hàng đợi xuất video chạy chung tiến trình với server
  }
  // Khung bị che hoặc máy quay di chuyển thì gỡ riêng. Độ đậm đo ở đó bị nhiễu theo cảnh nên lấy trung vị trong khoảng 1 giây.
  const steady = (t: number) => median(measured.slice(Math.max(0, t - 15), t + 16));
  frames.forEach((frame, t) => {
    const pose = poses[t];
    if (background && pose) paste(frame, background, pose);
    else unblend(frame, toAlpha(steady(t)));
  });
  return true;
}

/**
 * Gỡ sao trên ảnh Flow (cùng vị trí với clip, phóng theo cỡ ảnh). `rgb`: 3 kênh màu nối tiếp của ô vuông cạnh `n`, được sửa tại chỗ.
 * Trả về false (không sửa gì) nếu ảnh không có ngôi sao.
 */
export function removeStarFromImage(rgb: Uint8Array, n: number): boolean {
  const channels = [0, 1, 2].map((c) => rgb.subarray(c * n * n, (c + 1) * n * n));
  // Đo độ đậm trên bản thu về cỡ clip, thang sáng 16–235 như video.
  const small = Uint8Array.from({ length: S * S }, (_, i) => {
    const x = (((i % S) + 0.5) * n) / S - 0.5, y = ((Math.floor(i / S) + 0.5) * n) / S - 0.5;
    return clamp(16 + (channels.reduce((sum, px) => sum + sample(px, n, x, y), 0) / 3) * (219 / 255));
  });
  const opacity = starOpacity(small);
  if (opacity < 0.15) return false;
  const alpha = toAlpha(opacity), p = plane(0, n, 255);
  const known = (i: number) => (alpha < 1 && p.star[i] && !p.isEdge[i]) || (alpha === ALPHA ? !p.isEdge[i] : !p.isWhole[i]);
  const holes = p.star.flatMap((_, i) => (known(i) ? [] : [i]));
  const grain = grainOf(channels[0].map((_, i) => channels.reduce((sum, px) => sum + px[i], 0) / 3), p);
  for (const px of channels) {
    if (alpha < 1) for (const i of p.core) px[i] = clamp((px[i] - alpha * 255) / (1 - alpha));
    fillTextured(px, holes, known, n, grain);
  }
  return true;
}
