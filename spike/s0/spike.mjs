// S0 — thử nghiệm: ảnh + clip + nhạc + chữ tiếng Việt → MP4 1080×1920 bằng FFmpeg đóng kèm.
// Chạy: pnpm spike:s0 [jitter|text|pipeline]   (không tham số = chạy cả ba)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const FFMPEG = require('ffmpeg-static');
const FFPROBE = require('@ffprobe-installer/ffprobe').path;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
// Mọi lệnh chạy với cwd = OUT và đường dẫn tương đối, nên không phải escape đường dẫn trong filtergraph.
const FONTS = path.relative(OUT, path.join(HERE, '../../assets/fonts'));
const W = 1080, H = 1920, FPS = 30;

function run(bin, args, onStdout) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const p = spawn(bin, args, { cwd: OUT });
    let stderr = '', stdout = '';
    p.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    p.stdout.on('data', (d) => (onStdout ? onStdout(d) : (stdout += d)));
    p.on('error', reject);
    p.on('close', (code) =>
      code === 0
        ? resolve({ ms: Math.round(performance.now() - t0), stdout })
        : reject(new Error(`${path.basename(bin)} exit ${code}\n${args.join(' ')}\n${stderr}`)));
  });
}
const ff = (args, onStdout) => run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], onStdout);

// ---- Chuyển động cho ảnh tĩnh -------------------------------------------------
// Mọi preset quy về: Z = độ zoom, FX/FY = mép trái/trên của khung nhìn (tỉ lệ 0..1), P = tiến độ 0..1.
function motion(preset, strength, frames, P) {
  const zEnd = 1 + strength;
  const Z = { zoom_in: `(1+${strength}*${P})`, zoom_out: `(${zEnd}-${strength}*${P})` }[preset] ?? `${zEnd}`;
  const mid = `((1-1/${Z})/2)`, fwd = `((1-1/${Z})*${P})`, back = `((1-1/${Z})*(1-${P}))`;
  const FX = { pan_right: fwd, pan_left: back }[preset] ?? mid;
  const FY = { pan_down: fwd, pan_up: back }[preset] ?? mid;
  return { Z, FX, FY };
}

const METHODS = {
  // zoompan: k = hệ số phóng to ảnh trước khi zoom để giảm rung do làm tròn toạ độ.
  zoompan: (k) => (preset, strength, frames) => {
    const { Z, FX, FY } = motion(preset, strength, frames, `(on/${frames - 1})`);
    const w = W * k, h = H * k;
    return {
      input: [],
      vf: `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},` +
        `zoompan=z='${Z}':x='iw*${FX}':y='ih*${FY}':d=${frames}:s=${W}x${H}:fps=${FPS}`,
    };
  },
  // perspective: nội suy toạ độ thực, không làm tròn theo pixel.
  perspective: () => (preset, strength, frames) => {
    const { Z, FX, FY } = motion(preset, strength, frames, `(in/${frames - 1})`);
    const x0 = `W*${FX}`, x1 = `W*(${FX}+1/${Z})`, y0 = `H*${FY}`, y1 = `H*(${FY}+1/${Z})`;
    return {
      input: ['-framerate', String(FPS)],
      vf: `scale=1350:2400:force_original_aspect_ratio=increase,crop=1350:2400,` +
        `loop=loop=${frames - 1}:size=1,setpts=N/(${FPS}*TB),` +
        `perspective=x0='${x0}':y0='${y0}':x1='${x1}':y1='${y0}':x2='${x0}':y2='${y1}':x3='${x1}':y3='${y1}'` +
        `:sense=source:eval=frame:interpolation=cubic,scale=${W}:${H}`,
    };
  },
};
// Đã đo (M2, 150 frame): perspective rung 0,05 px; zoompan x4 rung 0,15–0,18 px nhưng nhanh hơn ~1,6 lần.
// Mặc định perspective; SPIKE_MOTION=zoompan để so sánh.
const CHOSEN = process.env.SPIKE_MOTION === 'zoompan' ? METHODS.zoompan(4) : METHODS.perspective();

// ---- 1. Đo độ rung ------------------------------------------------------------
// Ảnh đen có 2 ô trắng: A ở tâm, B lệch tâm. Với zoom/pan tuyến tính, tâm của B phải đi theo đường thẳng
// theo số frame; độ rung = sai lệch lớn nhất so với đường thẳng khớp nhất (pixel).
async function jitter() {
  await ff(['-f', 'lavfi', '-i', 'color=black:s=2160x3840', '-vf',
    'drawbox=x=1040:y=1880:w=80:h=80:color=white:t=fill,drawbox=x=500:y=920:w=80:h=80:color=white:t=fill',
    '-frames:v', '1', 'jitter.png']);
  const frames = 150, rows = [];
  const candidates = {
    'zoompan x1': METHODS.zoompan(1), 'zoompan x2': METHODS.zoompan(2), 'zoompan x4': METHODS.zoompan(4),
    perspective: METHODS.perspective(),
  };
  for (const [name, build] of Object.entries(candidates)) {
    for (const preset of ['zoom_in', 'pan_right']) {
      const { input, vf } = build(preset, 0.08, frames);
      const a = [], b = [];
      let buf = Buffer.alloc(0);
      const { ms } = await ff([...input, '-i', 'jitter.png', '-vf', vf, '-frames:v', String(frames),
        '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= W * H) {
          a.push(centroid(buf, 440, 640, 860, 1060));
          b.push(centroid(buf, 0, 440, 0, 800));
          buf = buf.subarray(W * H);
        }
      });
      rows.push({
        method: name, preset, ms, frames: b.length,
        'B rung (px)': +Math.max(residual(b.map((p) => p[0])), residual(b.map((p) => p[1]))).toFixed(3),
        'A lệch tâm (px)': preset === 'zoom_in'
          ? +Math.max(spread(a.map((p) => p[0])), spread(a.map((p) => p[1]))).toFixed(3) : '-',
      });
    }
  }
  console.table(rows);
  return rows;
}
function centroid(frame, x0, x1, y0, y1) {
  let s = 0, sx = 0, sy = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const w = frame[y * W + x] - 40;
    if (w > 0) { s += w; sx += w * x; sy += w * y; }
  }
  return [sx / s, sy / s];
}
function residual(v) { // sai lệch lớn nhất so với đường thẳng bình phương tối thiểu
  const n = v.length, mx = (n - 1) / 2, my = v.reduce((p, c) => p + c, 0) / n;
  let sxy = 0, sxx = 0;
  v.forEach((y, x) => { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; });
  const k = sxy / sxx;
  return Math.max(...v.map((y, x) => Math.abs(y - (my + k * (x - mx)))));
}
const spread = (v) => (Math.max(...v) - Math.min(...v)) / 2;

// ---- 2. Chữ tiếng Việt --------------------------------------------------------
const SAMPLE = [
  'Phối blazer màu be: thanh lịch, dễ ứng dụng mỗi ngày',
  'Ế Ậ Ữ Ỗ Ợ Ặ Ễ Ỵ — CHỮ HOA CÓ DẤU',
  'NFD: ' + 'Tiếng Việt có dấu chồng: ế ậ ữ'.normalize('NFD'),
];
function assFile(name, lines) {
  // lines: [{ text, start, end, marginV? }] — thời gian tính bằng giây
  const ts = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;
  writeFileSync(path.join(OUT, name), [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV',
    'Style: Default,Be Vietnam Pro,72,&H00FFFFFF,&H00000000,&H80000000,-1,1,5,0,2,80,80,360', '',
    '[Events]', 'Format: Layer, Start, End, Style, MarginV, Text',
    ...lines.map((l) => `Dialogue: 0,${ts(l.start)},${ts(l.end)},Default,${l.marginV ?? 0},${l.text.normalize('NFC')}`),
  ].join('\n'));
}
async function text() {
  const bg = ['-f', 'lavfi', '-i', `color=0x224466:s=${W}x${H}`];
  assFile('text.ass', SAMPLE.map((t, i) => ({ text: t, start: 0, end: 5, marginV: 1300 - i * 450 })));
  await ff([...bg, '-vf', `ass=text.ass:fontsdir=${FONTS}`, '-frames:v', '1', 'text_ass.png']);
  SAMPLE.forEach((t, i) => writeFileSync(path.join(OUT, `dt${i}.txt`), t));
  const dt = SAMPLE.map((_, i) =>
    `drawtext=fontfile=${FONTS}/BeVietnamPro-Bold.ttf:textfile=dt${i}.txt:fontsize=72:fontcolor=white` +
    `:borderw=5:bordercolor=black:x=(w-text_w)/2:y=${300 + i * 450}`).join(',');
  await ff([...bg, '-vf', dt, '-frames:v', '1', 'text_drawtext.png']);
  console.log('Đã xuất out/text_ass.png và out/text_drawtext.png — mở ra để kiểm tra dấu.');
}

// ---- 3. Chạy trọn: 5 ảnh + 1 clip + nhạc + chữ → MP4 --------------------------
async function pipeline() {
  const img = (src, name) => ff(['-f', 'lavfi', '-i', src, '-frames:v', '1', '-q:v', '2', name]);
  await Promise.all([
    img('mandelbrot=size=3000x4000', 'i1.jpg'),
    img('testsrc2=size=4000x3000', 'i2.jpg'),
    img('gradients=size=1500x1500:seed=7', 'i3.jpg'),
    img('mandelbrot=size=2000x3000:start_scale=1.5', 'i4.jpg'),
    img(`testsrc=size=${W}x${H}`, 'i5.jpg'),
    // clip cố ý "khó": HEVC, 720×1280, 25 fps, có tiếng
    ff(['-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440',
      '-t', '5', '-c:v', 'libx265', '-tag:v', 'hvc1', '-c:a', 'aac', 'clip.mp4']),
    ff(['-f', 'lavfi', '-i', "aevalsrc='0.2*sin(2*PI*220*t)+0.2*sin(2*PI*277*t)+0.15*sin(2*PI*330*t)':d=40",
      '-c:a', 'libmp3lame', 'music.mp3']),
  ]);
  const scenes = [
    { src: 'i1.jpg', preset: 'zoom_in', text: '3 cách phối blazer màu be' },
    { src: 'i2.jpg', preset: 'pan_right', text: 'Kiểu 1: công sở thanh lịch, dễ ứng dụng mỗi ngày' },
    { src: 'clip.mp4', text: 'Clip sản phẩm thật' },
    { src: 'i3.jpg', preset: 'zoom_out', text: 'Kiểu 2: dạo phố năng động' },
    { src: 'i4.jpg', preset: 'pan_up', text: 'Kiểu 3: nữ tính, nhẹ nhàng' },
    { src: 'i5.jpg', preset: 'zoom_in', text: 'Lưu lại để thử nhé!' },
  ];
  const sec = 4.5, frames = sec * FPS, enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
    '-pix_fmt', 'yuv420p', '-r', String(FPS), '-frames:v', String(frames), '-an'];
  const timings = [];
  for (const [i, s] of scenes.entries()) {
    assFile(`s${i}.ass`, [{ text: s.text, start: 0.3, end: sec - 0.3 }]);
    const m = s.preset ? CHOSEN(s.preset, 0.08, frames) : { input: [],
      vf: `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS}` };
    const fade = i === 0 ? ',fade=t=in:d=0.4' : i === scenes.length - 1 ? `,fade=t=out:st=${sec - 0.6}:d=0.6` : '';
    const { ms } = await ff([...m.input, '-i', s.src, '-vf', `${m.vf},ass=s${i}.ass:fontsdir=${FONTS}${fade}`, ...enc, `s${i}.mp4`]);
    timings.push({ scene: i + 1, src: s.src, preset: s.preset ?? 'clip', ms });
  }
  writeFileSync(path.join(OUT, 'list.txt'), scenes.map((_, i) => `file 's${i}.mp4'`).join('\n'));
  const total = sec * scenes.length;
  const { ms: joinMs } = await ff(['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-i', 'music.mp3',
    '-filter_complex', `[1:a]afade=t=in:d=0.5,afade=t=out:st=${total - 1.5}:d=1.5,loudnorm=I=-16:TP=-1.5:LRA=11[a]`,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-t', String(total), '-movflags', '+faststart', 'final.mp4']);
  console.table(timings);

  // Kiểm tra đầu ra: đây là phép thử phải qua.
  const probe = JSON.parse((await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_streams',
    '-show_format', '-count_frames', 'final.mp4'])).stdout);
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  const checks = {
    'video h264': v.codec_name === 'h264',
    '1080x1920': v.width === W && v.height === H,
    '30 fps': v.r_frame_rate === '30/1',
    'yuv420p': v.pix_fmt === 'yuv420p',
    'đủ số frame': Number(v.nb_read_frames) === frames * scenes.length,
    'audio aac': a?.codec_name === 'aac',
    'thời lượng': Math.abs(Number(probe.format.duration) - total) < 0.1,
  };
  await ff(['-i', 'final.mp4', '-f', 'null', '-']); // giải mã toàn bộ, lỗi là dừng
  console.table(checks);
  const renderMs = timings.reduce((p, t) => p + t.ms, 0) + joinMs;
  console.log(`Video ${total}s, render ${(renderMs / 1000).toFixed(1)}s (ghép + nhạc: ${joinMs} ms)`);
  if (Object.values(checks).includes(false)) throw new Error('final.mp4 không đạt');
  return { timings, joinMs, renderMs, total, checks };
}

mkdirSync(OUT, { recursive: true });
const steps = { jitter, text, pipeline };
const want = process.argv[2] ? [process.argv[2]] : Object.keys(steps);
const results = {};
for (const name of want) results[name] = await steps[name]();
writeFileSync(path.join(OUT, `results-${want.join('-')}.json`), JSON.stringify(results, null, 2));
