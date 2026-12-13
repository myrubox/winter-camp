// Зимний костёр. Настройки относительно исходного значения 1.
const SNOW_DENSITY = 1;
const FIRE_BRIGHTNESS = 1;

(() => {
  'use strict';
  const screen = document.querySelector('canvas');
  const ctx = screen.getContext('2d', { alpha: false });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const { sin, cos, abs, exp, pow, floor, round, min, max, hypot } = Math;
  const clamp = (x, a = 0, b = 1) => max(a, min(x, b));
  const mix = (a, b, t) => a + (b - a) * t;
  const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], clamp(t)));
  const scale = (c, a) => c.map(v => v * a);
  const rgb = c => 'rgb(' + c.map(v => clamp(round(v), 0, 255)).join(',') + ')';
  const bell = (x, y) => exp(-x * x - y * y);
  const pick = (str, n) => str[clamp(floor(n * str.length), 0, str.length - 1)];
  const font = size => 'bold ' + size + 'px Consolas, "Liberation Mono", "Courier New", monospace';
  function random(seed) {
    return () => {
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      return (seed >>> 0) / 4294967296;
    };
  }
  function noise(x, y) {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 4294967296;
  }
  // Непрерывный шум без замыкания по времени.
  function wave(t, seed) {
    const i = floor(t), f = t - i;
    return mix(noise(i, seed), noise(i + 1, seed), f * f * (3 - 2 * f)) * 2 - 1;
  }
  function buffer(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w);
    canvas.height = Math.ceil(h);
    return canvas.getContext('2d');
  }
  let W, H, cols, rows, dx, dy, size, cx, base, fireW, fireH, aspect, portrait;
  let still, light, clearSky, flakes, snowAtlas, logs, coals, tongues;
  const sparks = [];
  let time = Math.random() * 40, flashAt = time + 4, sparkIn = 0;
  let frame = 0, last = 0, dirty = true;

  function type(g) {
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.font = font(size);
  }
  function letter(g, x, y, ch, ink) {
    g.fillStyle = ink;
    g.fillText(ch, round((x + 0.5) * dx), round((y + 0.52) * dy));
  }

  // Окружающий свет меняет фон пробелов. Все контуры и фактура — знаки.
  function glow(g, x, y, rx, ry, color, strength) {
    g.save();
    g.translate(x, y);
    g.scale(rx, ry);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [pos, a] of [[0, 1], [.25, .71], [.55, .25], [.8, .055], [1, 0]]) {
      grad.addColorStop(pos, 'rgba(' + color + ',' + clamp(a * strength) + ')');
    }
    g.fillStyle = grad;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  // У каждой занятой ячейки есть холодный цвет и, рядом с костром, тёплый.
  function landscape() {
    const cells = new Array(cols * rows);
    const rand = random(1837);
    function put(x, y, ch, cold, warm = null, ground = false) {
      if (x >= 0 && x < cols && y >= 0 && y < rows) {
        cells[y * cols + x] = { ch, cold, warm, ground };
      }
    }
    const sky = still.createLinearGradient(0, 0, 0, H);
    for (const [v, c] of [[0, '#020613'], [.23, '#060f22'], [.47, '#091932'],
      [.59, '#07162b'], [.72, '#0b1c34'], [1, '#020715']]) sky.addColorStop(v, c);
    still.fillStyle = sky;
    still.fillRect(0, 0, W, H);
    glow(still, W * .5, H * .424, min(W * .52, H * .68), H * .5, '44,85,142', .56);
    const moonX = round(cx + min(cols * .124, H / dx * .206));
    const moonY = round(rows * .162);
    const radius = min(.049 * H, .084 * W);
    glow(still, moonX * dx, moonY * dy, radius * 5, radius * 5, '72,126,194', .18);
    glow(still, moonX * dx, moonY * dy, radius * 2, radius * 2, '122,185,237', .17);

    for (let i = 0; i < cols * rows * .011; i++) {
      const x = floor(rand() * cols), y = floor(rand() * rows * .45);
      const n = rand();
      put(x, y, n > .965 ? '+' : '.', scale([161, 206, 252], .23 + n * .64));
    }
    for (let y = -Math.ceil(radius / dy); y <= radius / dy; y++) {
      for (let x = -Math.ceil(radius / dx); x <= radius / dx; x++) {
        const u = x * dx / radius, v = y * dy / radius;
        const d = min(1 - hypot(u, v), hypot(u - .48, v + .32) - .92);
        if (d < -.04) continue;
        put(moonX + x, moonY + y, pick(':+*%@@', d * 3.2 + .14),
          blend([95, 155, 213], [219, 239, 253], .18 + d * 4));
      }
    }

    // Дальний заснеженный хребет в просвете за линией леса.
    for (let x = 0; x < cols; x++) {
      const u = (x - cx) / min(cols, H / dx * 1.65);
      const peak = .313 + min(abs(u + .092) * 1.14, .061 + abs(u - .031) * .82,
        .025 + abs(u - .154) * .95, .064 + abs(u + .21) * .9);
      const ridge = (peak + wave(u * 37, 5) * .011 + wave(u * 105, 4) * .006) * rows;
      for (let y = Math.ceil(ridge); y < rows * .57; y++) {
        const d = (y - ridge) / rows;
        const n = noise(x, y);
        const rock = wave((u + y / rows * .64) * 65, 7) + .4 * wave(u * 120, 9);
        const s = clamp((.62 + rock * .61 + n * .23) * exp(-d * 18));
        put(x, y, pick('..::+/\\#', s * .85 + n * .21), blend([27, 53, 89], [94, 144, 196], s * .84));
      }
    }

    const horizon = x => rows * (.591 + .013 * sin(x * .103) + .009 * sin(x * .27)
      - .047 * pow(abs(x - cx) / cx, 1.8));

    // Сначала ствол, затем ярусы снизу вверх. Две стороны ветви растут
    // независимо. Удлинённые лапы загибаются под тяжестью снежных шапок.
    function pine(mid, foot, height, spread, depth, seed) {
      const r = random(seed * 907);
      const top = foot - height, far = depth < .48;
      const lean = (r() - .5) * spread * .12;
      const side = Math.sign(cx - mid);
      const shade = blend([17, 36, 61], [3, 10, 23], depth);
      const needles = blend([27, 55, 84], [28, 62, 101], depth);
      const ice = blend([29, 59, 99], [151, 208, 255], depth);
      const trunk = max(0, floor(height * .032));
      for (let j = 0; j <= height; j++) {
        const y = top + j, half = floor(trunk * (.28 + .72 * j / height));
        const stem = round(mid + lean * (1 - j / height));
        for (let k = -half; k <= half; k++) {
          const lit = k * side === half;
          put(stem + k, y, r() < .81 ? '|' : '#', blend(shade, needles, (lit ? .86 : .43) * r()),
            !far && lit && j > .77 * height ? [140, 67, 28] : null);
        }
      }
      const tiers = clamp(round(height / (far ? 3.2 : 6.35)), 4, 12);
      for (let tier = tiers; tier >= 1; tier--) {
        const v = tier / tiers;
        const reach = pow(v, 1.16);
        const start = top + .765 * height * reach - 1;
        const stem = round(mid + lean * (1 - reach));
        const width = .55 + spread * pow(v, 1.04);
        const fall = max(1.1, height * (.025 + .119 * v));
        const thick = max(1, (height / tiers) * (.48 + .23 * v));
        for (const dir of [-1, 1]) {
          const length = width * (.83 + .23 * r());
          const offset = (r() - .5) * thick * .46;
          const bend = .83 + r() * .31;
          const phase = r() * 10;
          const toward = dir === side;
          for (let k = 0; k <= length; k++) {
            const x = stem + dir * k, u = k / length;
            const tuft = .48 + .34 * sin(k * 1.36 + phase) + .18 * sin(k * .66 + phase);
            const line = start + offset + fall * bend * (u * 1.53 - .53 * u * u)
              + (.46 - tuft) * min(1.85, thick * .28) + r() * .33;
            const end = line + thick * (1.11 - .61 * u + .28 * tuft) + r() * .71;
            const cap = min(2.57, .58 + thick * (.24 + .26 * tuft)) * (.74 + .48 * r());
            for (let y = round(line); y <= end; y++) {
              const d = y - line, n = r();
              if (end - y < 1.2 && n < .27) continue;
              const snowy = d < cap && n > .01 + .075 * (1 - tuft);
              const slash = dir < 0 ? '/' : '\\';
              let ch, color;
              if (snowy) {
                const b = (.28 + .24 * tuft + .21 * n + .49 * u) * (toward ? 1 : .79)
                  * (1 - .19 * v) * (d > .75 ? .65 : 1);
                color = blend(needles, ice, b);
                ch = n < .385 ? slash : pick('**+#%###@', r());
              } else {
                const b = (n * .58 + .14 + .25 * u) * (1 - .25 * v);
                color = blend(shade, needles, b);
                ch = k === 0 ? '|' : n > .69 ? slash : pick('.:|#%/\\', r());
              }
              if (far) color = blend([6, 18, 38], color, .82);
              const lit = !far && toward && y > rows * .45 && u > .19;
              const warm = lit ? scale(snowy ? [255, 170, 83] : [125, 55, 26],
                (.55 + .54 * u) * (.7 + .36 * n)) : null;
              put(x, y, ch, color, warm);
            }
          }
        }
      }
      const tip = round(mid + lean);
      put(tip, top, '|', scale(ice, .69));
      if (!far) {
        put(tip, top + 1, '*', scale(ice, .88));
        put(tip - 1, top + 2, '/', scale(ice, .63));
        put(tip + 1, top + 2, '\\', scale(ice, .72));
      }
    }

    for (let layer = 0; layer < 2; layer++) {
      for (let x = -5; x < cols + 6;) {
        const f = abs(x - cx) / cx;
        const h = round(rows * (.093 + .11 * rand() + f * .12 + layer * .018));
        const w = h * (.22 + rand() * .13);
        pine(x, round(horizon(x)) + 1 + layer, h, w, .15 + layer * .17 + rand() * .105, x + 157 * layer);
        x += max(2, round(w * (.66 + rand() * .78)));
      }
    }

    // Волны на поляне и тени от крайних елей. Снег отражает огонь
    // сильнее у кострища, где из точек проступают более плотные знаки.
    for (let x = 0; x < cols; x++) {
      const u = (x - cx) * dx / H;
      const horizonY = round(horizon(x));
      for (let y = horizonY; y < rows; y++) {
        const v = (y - base) / rows;
        const n = noise(x + 17, y + 28);
        const ridge = y + 1.28 * sin(x * .086 + y * .21) + 1.85 * cos(x * .048 - y * .3);
        const crest = wave(ridge * .51, 41) * .27 + .12 * sin(ridge * 2.5);
        const shadow = clamp(.37 + n * .51 + crest - abs(u) * .39 - max(0, v) * 1.21);
        const edge = (y - horizonY) / rows;
        const lightPool = bell(u / (.305 - .11 * portrait), (v - .017) / .097);
        const b = clamp(shadow + lightPool * .41 - .12 * exp(-edge * 50));
        const pit = hypot((x - cx) / (fireW * 1.56), (y - base - .105 * fireH) / (.21 * fireH));
        if (pit < .92 + n * .16) continue;
        const cold = blend([12, 27, 51], [118, 178, 229], shadow * (1 - .6 * exp(-edge * 30)));
        const warm = blend([125, 53, 14], [255, 209, 113], clamp(.11 + .66 * b + n * .27));
        const ch = pick('  .....:::++*%', n * .55 + .52 * b + .13 * crest);
        put(x, y, ch, cold, warm, true);
      }
    }

    // На телефоне ближние ели занимают больше ширины кадра.
    // На сверхшироких экранах продолжаем лес за основной группой.
    const span = min(cols, H / dx * 1.98);
    const trees = [
      [-.16, .322, .607, .058, .52], [.17, .314, .621, .062, .57],
      [-.214, .216, .646, .095, .74], [.236, .19, .65, .104, .76],
      [-.399, .144, .68, .128, .59], [.395, .172, .674, .12, .61],
      [-.312, .059, .707, .151, .93], [.339, .092, .72, .148, .9],
      [-.469, -.088, .779, .193, .9], [.491, -.14, .798, .2, .95]
    ];
    for (let i = 0; i < trees.length; i++) {
      const [x, top, bottom, w, depth] = trees[i];
      const px = cx + x * span * (1 + portrait * .16);
      const width = w * span * (1 + portrait * .55);
      const y = bottom + .025 * portrait;
      pine(round(px), round(y * rows), round((y - top) * rows), width, depth, 31 + i * 18);
    }
    for (let offset = .618; offset < cols / span / 2 + .16; offset += .145) {
      for (const dir of [-1, 1]) {
        pine(round(cx + dir * offset * span), round((.69 + rand() * .1) * rows),
          round((.66 + rand() * .27) * rows), span * .16, .84, round(offset * 92) * dir);
      }
    }

    // Небольшие пучки травы выступают из сугробов на переднем плане.
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 13; i++) {
        const x = round(cx + dir * cols * (.21 + rand() * .3));
        const y = round(rows * (.725 + .26 * rand()));
        const h = round((1.4 + (y / rows - .7) * 12) * (.5 + rand() * .65));
        for (let j = -h; j <= h; j++) {
          const d = round((h - abs(j) * .68) * rand());
          for (let k = 0; k < d; k++) {
            put(x + j + Math.sign(j) * floor(k * .57), y - k,
              j < 0 ? '\\' : j > 0 ? '/' : '|', scale([51, 86, 124], .32 + .6 * rand()));
          }
        }
      }
    }

    // Два кэша с одинаковыми знаками. Небольшой фрагмент с отсветом
    // смешивается с основой пропорционально текущей силе огня.
    const rx = (.48 - portrait * .166) * H;
    const ry = H * .325;
    const ox = round((cx + .5) * dx), oy = round((base + 1) * dy);
    const x0 = max(0, floor(ox - rx)), y0 = max(0, floor(oy - ry));
    const layer = buffer(min(W, ox + rx) - x0, H - y0);
    light = { layer, x0, y0 };
    layer.translate(-x0, -y0);
    layer.drawImage(still.canvas, 0, 0);
    glow(layer, ox, oy - H * .078, rx * .72, H * .325, '149,51,13', .58);
    glow(layer, ox, oy, rx, H * .162, '255,144,38', .68);
    glow(layer, ox, oy + .024 * H, 2 * fireW * dx, .061 * H, '17,6,9', 1);
    // Сохраняем цвет пробелов, чтобы огонь перекрывал знаки пейзажа.
    const left = round((cx - 1.7 * fireW) * dx), top = round((base - 1.72 * fireH) * dy);
    const paper = buffer(W - 2 * left, round((base + 1) * dy) - top);
    paper.drawImage(still.canvas, -left, -top);
    paper.globalAlpha = .8;
    paper.drawImage(layer.canvas, x0 - left, y0 - top);
    clearSky = { paper, left, top };
    type(layer);
    type(still);
    cells.forEach(({ ch, cold, warm, ground }, i) => {
      if (ch === ' ') return;
      const x = i % cols, y = floor(i / cols);
      const px = (x + .5) * dx - ox, py = (y + .5) * dy - oy;
      const ink = rgb(cold);
      letter(still, x, y, ch, ink);
      if (abs(px) > rx + size || py < -ry - size) return;
      let lit = ink;
      if (warm) {
        const power = ground ? bell(px / (rx * .67), py / (H * .128)) * clamp(6 * (1 - abs(px / rx)))
          : bell(px / (rx * .83), (py + H * .078) / (H * .162)) * clamp(1 - abs(px / rx) ** 4)
          * clamp((py / H + .316) * 12);
        lit = rgb(blend(cold, warm, power * 1.72));
      }
      letter(layer, x, y, ch, lit);
    });
  }

  function camp() {
    // Поленья очерчены в координатах костра, независимо от формата окна.
    const wood = new Map();
    const r = random(1837);
    function log(x1, y1, x2, y2, thick, back = false) {
      const a = x2 - x1, b = y2 - y1, dd = a * a + b * b;
      for (let j = -6; j <= 9; j++) {
        for (let i = -26; i <= 26; i++) {
          const x = i * 13 / fireW, y = j * 20 / fireH;
          const u = ((x - x1) * a + (y - y1) * b) / dd;
          const v = (y - y1 - u * b) / thick;
          const end = hypot((x - x2) * .63, y - y2) / thick;
          if (end > 1 && (u < 0 || u > 1 || abs(v) > 1)) continue;
          let ch, color;
          if (end < 1) {
            ch = end < .58 ? '@' : '%';
            color = blend([111, 42, 22], [255, 175, 70], clamp(.93 - .58 * end + r() * .23));
          } else {
            ch = r() < .39 ? pick('##%@', r()) : a * b < 0 ? '/' : '\\';
            const hot = clamp(.56 - .58 * v + .34 * r() - .24 * abs(x / 12));
            color = blend([48, 18, 19], [252, 94, 21], pow(hot, 2));
            if (v < -.48 && r() > .29) color = blend(color, [255, 162, 46], r() * .86);
          }
          wood.set(j * 100 + i, { i, j, ch, ink: rgb(color), back });
        }
      }
    }
    log(-6, 1, 15.4, -1.6, 1.42, true);
    log(6, .9, -15.5, -1.12, 1.4, true);
    log(-11.7, 3.67, 11.3, -1.02, 1.32);
    log(-11.4, -1.02, 12.6, 3.54, 1.51);
    logs = [...wood.values()];
    coals = [];
    for (let i = -1.37 * fireW | 0; i <= 1.37 * fireW; i++) {
      for (let j = 0; j < fireH * .29; j++) {
        if (wood.has(j * 100 + i)) continue;
        if (hypot(i / (fireW * 1.32), (j / fireH - .106) / .135) > .84 + r() * .23) continue;
        coals.push({ i, j, ch: pick('+*%@#', r()), heat: r(), seed: floor(r() * 500) });
      }
    }
    // Положение корня, наклон, высота, ширина и фаза языка пламени.
    tongues = [
      [-.62, -.19, .47, .29, 15], [.62, .15, .41, .32, 23],
      [-.37, -.16, .72, .36, 34], [.39, .15, .69, .35, 53],
      [.03, .04, 1, .47, 42], [-.06, -.06, .48, .71, 79]
    ];
  }

  const palette = [[151, 34, 13], [244, 60, 12], [255, 108, 16], [255, 161, 21],
    [255, 207, 54], [255, 237, 129], [255, 254, 211], [255, 255, 245]];
  let aura, ramp, heatMap, stride, glowWidth;
  function fireInk() {
    ramp = Array.from({ length: 64 }, (_, i) => {
      const t = i / 63 * (palette.length - 1);
      const c = blend(palette[floor(t)], palette[min(palette.length - 1, floor(t) + 1)], t % 1);
      return rgb(scale(c, pow(FIRE_BRIGHTNESS, .52)));
    });
    glowWidth = Math.ceil(1.7 * fireW);
    stride = 2 * glowWidth + 1;
    heatMap = new Float32Array(stride * Math.ceil(1.72 * fireH));
    aura = buffer(size * 5, size * 5);
    glow(aura, 2.5 * size, 2.5 * size, 2.5 * size, 2.5 * size, '255,85,5', .127);
  }

  function flames(t, flare) {
    heatMap.fill(0);
    // Возмущения проходят от основания к кончику. У каждого языка свои
    // скорость потока, длина и изгиб, общий ветер сильнее вверху.
    for (const [x0, lean, h, width, id] of tongues) {
      const height = h * (1 + .21 * wave(t * 2.26, id) + .108 * wave(t * 4.7, id + 23)
        + flare * .22);
      const shift = .125 * wave(t * 1.28, 186);
      const speed = 4.93 + id * .021;
      for (let j = 0; j <= fireH * height; j++) {
        const y = j / fireH, v = y / height;
        const flow = t * speed - y * 9;
        const curl = .174 * sin(flow + id) + .091 * sin(flow * 1.47 + id * 3)
          + .133 * wave(t * 3.17 - y * 3, id + 5);
        const mid = x0 + v * (lean + curl) + y * shift;
        const radius = width * pow(1 - v, .71) * (1 + (.095 + .21 * v) * sin(flow * 1.38 + id)
          + v * .32 * sin(flow * 2.17 + id * 2)) + .028;
        const left = Math.ceil((mid - radius) * fireW);
        const right = floor((mid + radius) * fireW);
        for (let i = left; i <= right; i++) {
          const z = abs(i / fireW - mid) / radius;
          const grain = .043 * sin(i * 3.4 + flow * 1.37 + id) + .066 * (noise(i, j) - .5);
          const power = .07 + (.91 - .41 * v) * (1 - z * z) - .26 * v
            + grain + .087 * sin(1.65 * flow + i * .53) + flare * .11;
          if (power < .038) continue;
          const index = j * stride + i + glowWidth;
          if (power > heatMap[index]) heatMap[index] = power;
        }
      }
    }

    // Стираем только те ячейки, которые в этом кадре заняты пламенем.
    const { paper, left, top } = clearSky;
    heatMap.forEach((p, index) => {
      if (!p) return;
      const col = cx + index % stride - glowWidth, row = base - floor(index / stride);
      const x = round(col * dx), y = round(row * dy);
      const w = round((col + 1) * dx) - x, h = round((row + 1) * dy) - y;
      ctx.drawImage(paper.canvas, x - left, y - top, w, h, x, y, w, h);
    });
    for (const c of coals) {
      const level = clamp(c.heat * .66 + .19 * wave(t * 2, c.seed) + .08 * flare);
      const ink = level < .19 ? '#72271e' : ramp[round(level * 48)];
      letter(ctx, cx + c.i, base + c.j, c.ch, ink);
    }
    for (const m of logs) {
      const index = -m.j * stride + m.i + glowWidth;
      if (m.j <= 0) {
        if (m.back && heatMap[index]) continue;
        heatMap[index] = 0;
      }
      letter(ctx, cx + m.i, base + m.j, m.ch, m.ink);
    }
    ctx.globalCompositeOperation = 'lighter';
    heatMap.forEach((p, index) => {
      if (!p) return;
      const i = index % stride - glowWidth, j = floor(index / stride);
      ctx.globalAlpha = clamp((p * .83 + .13) * FIRE_BRIGHTNESS);
      ctx.drawImage(aura.canvas, round((cx + i + .5) * dx - size * 2.5),
        round((base - j + .5) * dy - size * 2.5));
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    heatMap.forEach((p, index) => {
      if (!p) return;
      const i = index % stride - glowWidth, j = floor(index / stride);
      const ch = pick(':+**#%%@@@@', p + .16 * (noise(i + 11, j) - .5));
      letter(ctx, cx + i, base - j, ch, ramp[round(63 * clamp(p))]);
    });
  }

  function embers(dt, wind, flare, warmup = false) {
    sparkIn -= dt;
    while (sparkIn <= 0) {
      const r = Math.random;
      sparks.push({
        x: (r() - .5) * 1.58, y: .13 + .33 * r(), age: 0, speed: .47 + r() * .74,
        life: .76 + 1.87 * r(), phase: 6.28 * r(), drift: r() * .53 - .189,
        bright: .53 + r() * .47
      });
      sparkIn += (.021 + Math.random() * .063) / (1 + flare * 2.4);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.age += dt;
      const a = s.age / s.life;
      if (a >= 1) { sparks.splice(i, 1); continue; }
      s.x += dt * (s.drift + .33 * wind + .41 * sin(s.phase + s.age * 4.32));
      s.y += dt * s.speed * (1 - a * .47);
      if (warmup) continue;
      const heat = s.bright * (1 - a * a);
      ctx.globalAlpha = clamp(heat * 2.6);
      ctx.drawImage(aura.canvas, (cx + .5 + s.x * fireW) * dx - 2 * size,
        (base + .5 - s.y * fireH) * dy - 2 * size, size * 4, size * 4);
      ctx.fillStyle = ramp[round(heat * 46)];
      ctx.fillText(heat > .8 ? '*' : heat > .44 ? '+' : '.',
        (cx + .5 + s.x * fireW) * dx, (base + .5 - s.y * fireH) * dy);
    }
    ctx.globalAlpha = 1;
  }

  // Атлас снежинок позволяет двигать символы без округления к ячейке.
  // Вдали — точки, вблизи — более крупные звёздочки и плюсы.
  function snowfall(previous) {
    flakes = [];
    const rand = random(487);
    const count = round(SNOW_DENSITY * cols * rows * .032);
    const tile = size * 3;
    snowAtlas = buffer(tile * 9, tile * 2);
    type(snowAtlas);
    const glyphs = ['.', '.', '.', '.', '+', '*', '.', '+', '*'];
    const sizes = [.8, .97, 1.21, 1.38, .95, .97, 1.82, 1.36, 1.71];
    for (let j = 0; j < 18; j++) {
      const kind = j % 9;
      snowAtlas.fillStyle = j >= 9 ? '#ffdb91' : '#dbf0ff';
      snowAtlas.font = font(sizes[kind] * size);
      if (kind >= 6) {
        snowAtlas.shadowColor = j >= 9 ? '#ff9d44' : '#92c8ff';
        snowAtlas.shadowBlur = size * .5;
      } else snowAtlas.shadowBlur = 0;
      snowAtlas.fillText(glyphs[kind], tile * (kind + .5), tile * (floor(j / 9) + .5));
    }
    for (let i = 0; i < count; i++) {
      const d = rand();
      const depth = d < .52 ? 0 : d < .845 ? 1 : 2;
      const kind = depth * 3 + floor(rand() * 3);
      const speed = [.018, .046, .093][depth] * (.68 + .75 * rand());
      const s = { depth, kind, speed, x: rand(), y: rand(), phase: rand() * 6.28,
        sway: rand() * 1.22 + .61, drift: rand() * .26 - .13,
        alpha: [.24, .51, .85][depth] * (.53 + .71 * rand()) };
      flakes.push(previous?.[i] || s);
    }
  }

  function snow(dt, wind, front) {
    const tile = size * 3;
    for (const s of flakes) {
      if ((s.depth === 2) !== front) continue;
      const turn = sin(time * s.sway + s.phase);
      const breeze = wind + .18 * sin(7 * s.y + .86 * time) + .08 * cos(13 * s.x - .64 * time);
      s.x += dt * s.speed / aspect * (breeze + s.drift + .265 * turn);
      s.y += dt * s.speed * (1 + .103 * turn);
      if (s.y > 1.03) {
        s.y -= 1.06;
        s.x = Math.random();
        s.phase = Math.random() * 6.28;
      }
      if (s.x > 1.05) s.x -= 1.1;
      if (s.x < -.05) s.x += 1.1;
      const x = s.x * W, y = s.y * H;
      const lit = bell((x - W * .5) / (fireW * dx * 1.54), (y - base * dy) / (.21 * H));
      ctx.globalAlpha = clamp(s.alpha * (.9 + .1 * turn) * (1 - .75 * lit));
      ctx.drawImage(snowAtlas.canvas, s.kind * tile, lit > .38 ? tile : 0, tile, tile,
        x - tile * .5, y - tile * .5, tile, tile);
    }
    ctx.globalAlpha = 1;
  }

  function compose() {
    const ratio = min(2.5, window.devicePixelRatio || 1, 4200 / max(screen.clientWidth, screen.clientHeight));
    W = screen.width = max(1, round(screen.clientWidth * ratio));
    H = screen.height = max(1, round(screen.clientHeight * ratio));
    aspect = W / H;
    portrait = clamp((1.29 - aspect) / .86);
    // В исходном winter_camp.py было 76 строк и основание на 59-й.
    rows = round(clamp(H / (ratio * (9.55 - portrait * 1.75)), 56, 90 + 12 * portrait));
    dy = H / rows;
    cols = clamp(2 * floor(W / (dy * 1.18)) + 1, 3, 435);
    dx = W / cols;
    size = max(4, round(min(dy * 1.04, dx * 1.8)));
    cx = floor(cols / 2);
    base = round(.766 * rows);
    fireW = max(2, min(H * (.105 - .019 * portrait), W * .157) / dx);
    fireH = max(5, min(.251 * H, .515 * W) / dy);
    still = buffer(W, H);
    type(ctx);
    landscape();
    camp();
    fireInk();
    snowfall(flakes);
    if (!sparks.length) {
      for (let i = 0; i < 80; i++) embers(.03, .17, 0, true);
    }
    dirty = false;
  }

  function draw(now) {
    frame = 0;
    if (document.hidden) return;
    // На 120/144 Гц достаточно каждого второго кадра.
    if (last && now - last < 12.8) {
      frame = requestAnimationFrame(draw);
      return;
    }
    if (dirty) {
      if (!screen.clientWidth || !screen.clientHeight) return;
      compose();
    }
    const dt = last ? clamp((now - last) * .001, 0, .068) : 0;
    last = now;
    time += dt;
    if (time - flashAt > 1.7) flashAt = time + 2.8 + Math.random() * 7;
    const age = time - flashAt;
    const flare = exp(-((age / (age < 0 ? .162 : .48)) ** 2));
    const wind = .137 + .45 * wave(time * .262, 92) + .19 * wave(time * .624, 17);
    const heat = .804 + .055 * wave(time * 3.54, 6) + .051 * wave(time * 6.47, 2) + .193 * flare;
    ctx.drawImage(still.canvas, 0, 0);
    ctx.globalAlpha = clamp(heat * FIRE_BRIGHTNESS);
    ctx.drawImage(light.layer.canvas, light.x0, light.y0);
    ctx.globalAlpha = 1;
    snow(dt, wind, false);
    flames(time, flare);
    embers(dt, wind, flare);
    snow(dt, wind, true);
    if (!reduced.matches) frame = requestAnimationFrame(draw);
  }
  function resume() {
    cancelAnimationFrame(frame);
    last = 0;
    if (!document.hidden) frame = requestAnimationFrame(draw);
  }
  window.addEventListener('resize', () => { dirty = true; resume(); });
  document.addEventListener('visibilitychange', resume);
  reduced.addEventListener('change', resume);
  resume();
})();
