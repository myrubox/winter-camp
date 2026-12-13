// Зимний костёр. Настройки относительно исходного значения 1.
const SNOW_DENSITY = 1;
const FIRE_BRIGHTNESS = 1;

(() => {
  'use strict';
  const screen = document.querySelector('canvas');
  const ctx = screen.getContext('2d', { alpha: false });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const { sin, cos, abs, exp, pow, floor, round, min, max, hypot, PI } = Math;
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
  // Одномерный градиентный шум Перлина и волна порыва слева направо.
  function perlin(t, seed) {
    const k = floor(t), f = t - k;
    const gradient = i => noise(i, seed) * 2 - 1;
    return 2.5 * mix(f * gradient(k), (f - 1) * gradient(k + 1),
      f ** 3 * (f * (6 * f - 15) + 10));
  }
  let forest, skyline, skyMask, flap, mug;
  let gustAt = time + 9, nextStar = time + 90 + Math.random() * 150, star;
  const dust = [];
  function gust(x) {
    return bell((time - gustAt - 2.6 * x) / 1.18, 0);
  }
  function breeze(x, delay) {
    const t = time - delay;
    return .09 + .41 * perlin(t * .22 - x * .49, 92)
      + .17 * perlin(t * .57 - x, 17) + .52 * gust(x + delay / 2.6);
  }

  let treeAt;
  function shakeTree(x,y) {
    // Берём ближайшую видимую ветку, в том числе в просветах между знаками.
    let hit, distance=Infinity;
    for(let j=max(0,round(y)-2);j<=min(rows-1,round(y)+2);j++){
      for(let i=max(0,round(x)-3);i<=min(cols-1,round(x)+3);i++){
        const tree=treeAt[j*cols+i];
        const d=hypot((x-i)*dx,(y-j)*dy);
        if(tree && d<distance){hit=tree;distance=d;}
      }
    }
    if(!hit)return false;
    hit.shaken=time;
    const count=round(32+hit.depth*80);
    for(let i=0;i<count;i++){
      const index=hit.snowCells[floor(Math.random()*hit.snowCells.length)];
      dust.push({x:index%cols+Math.random(),y:floor(index/cols)+.5,
        age:-Math.random()*.38,v:Math.random(),manual:true});
    }
    if(dust.length>420)dust.splice(0,dust.length-420);
    activeUntil=max(activeUntil,time+2.2);
    return true;
  }

  function branches(dt) {
    if (time > gustAt + 7) gustAt = time + 14 + Math.random() * 32;
    for (const tree of forest) {
      const {mid, depth, seed, strips, cache} = tree;
      const x = mid / cols;
      const wind = breeze(x, .26 + tree.phase * .29);
      const bend = dx * (.13 + depth * .78) * tree.amp *
        (wind + .56 * perlin(time * tree.freq + tree.phase, seed));
      const age = time - tree.shaken;
      const shake = age>2 ? 0 : dx * (2.5+depth*2.7) * sin(22*age) * exp(-3.3*age);
      for (const [, a, b, weight] of strips) {
        const offset = bend * weight + shake * Math.sqrt(weight);
        // Дробную часть смещения выбираем в координатах текстуры.
        const pixel = floor(offset), fraction = offset - pixel;
        ctx.drawImage(cache.canvas, 1 - fraction, a, cache.canvas.width - 2, b - a,
          tree.left + pixel + 1, a + tree.upper, cache.canvas.width - 2, b - a);
      }
      if (depth > .5 && noise(seed, floor(gustAt)) > .36 && gust(x) > .72 && tree.shed !== gustAt && strips.length) {
        tree.shed = gustAt;
        const row = strips[floor(strips.length * (.52 + Math.random() * .42))][0];
        const start = tree.tips.get(row);
        for (let k = 0; k < 7; k++) dust.push({x:start, y:row, age:0, v:Math.random()});
      }
    }
    for (let i = dust.length - 1; i >= 0; i--) {
      const p = dust[i];
      p.age += dt;
      if (p.age < 0) continue;
      if (p.age > 1.65) { dust.splice(i, 1); continue; }
      p.y += dt * (p.manual ? 3 + 7*p.v + 11*p.age : 2 + 5*p.v + 4*p.age);
      p.x += dt * (3 * breeze(p.x / cols, .1) + 4 * p.v - 1);
      ctx.globalAlpha = p.manual ? clamp(p.age*8)*clamp((1.65-p.age)*1.25)
        : .68*sin(PI*p.age/1.65);
      ctx.fillStyle = p.manual ? '#eefaff' : '#bcdfff';
      const glyph=p.manual ? pick('..++**',p.v) : p.v>.8 ? '*' : '.';
      ctx.fillText(glyph,p.x*dx,p.y*dy);
    }
    ctx.globalAlpha = 1;
  }

  let lamp = true, tent, puffAt = -10, puffSide = 1, activeUntil = -1;
  // Общие часы пробежки. При ускорении фаза шага и положение непрерывны.
  let runner = null, nextAnimal = time + 3, crossings = 0;
  let caughtPointer = null;
  function startle(event) {
    if (!runner || dirty || reduced.matches) return false;
    const rect = screen.getBoundingClientRect();
    const x = (event.clientX - rect.left) * W/rect.width;
    const y = (event.clientY - rect.top) * H/rect.height;
    const pad = (event.pointerType === 'touch' ? 16 : 6) * W/rect.width;
    const {left, top, width, height} = runner;
    if (x < left-pad || x > left+width+pad || y < top-pad || y > top+height+pad) return false;
    runner.speed = min(2.35, runner.speed + .85);
    return true;
  }
  screen.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    caughtPointer = startle(event) ? event.pointerId : null;
  });
  screen.addEventListener('pointercancel', () => { caughtPointer=null; });

  function wildlife(dt) {
    if (reduced.matches) {
      runner = null;
      return;
    }
    if (time < nextAnimal) return;
    if (!runner) runner = {hare: crossings%2 === 1, elapsed:0, speed:1};
    const duration = runner.hare ? 4.35-portrait*1.65 : 3.25-portrait*1.35;
    runner.elapsed += dt * runner.speed;
    const progress = runner.elapsed / duration;
    if (progress >= 1) {
      crossings++;
      nextAnimal = time + (crossings===1 ? 2.4 : 11+Math.random()*18);
      runner = null;
      return;
    }
    if (runner.hare) hare(progress,duration);
    else squirrel(progress);
  }

  const winterCoat = [
    '              /##\\ ',
    '            /#%@@#\\',
    '    /######%@@@###*',
    '   /%@@@@@@@@###++ ',
    ' **#%@@@@@@%##/    ',
    '  +#%%@@%##+/      ',
    '    \\#%#*++        '
  ];
  function hare(progress,duration) {
    const unit = min(dy*.73,W*.015);
    const hops = round(duration*2.15);
    const step = progress*hops;
    const phase = step-floor(step);
    // В начале цикла лапы собраны. По снегу заяц не скользит.
    const air = clamp((phase-.13)/.8);
    const lift = 4*air*(1-air);
    const distance = (floor(step)+air)/hops;
    const x = -14*unit + (W+17*unit)*distance;
    const ground = H*.976+unit*.25*sin(12*progress);
    const y = ground-unit*(7.6+lift*(4.4+.55*sin(phase*PI+floor(step)*2.1)));
    const stretch = .56+.09*lift;
    runner.left=x-unit; runner.top=y-5*unit;
    runner.width=15*unit; runner.height=14*unit;
    ctx.save();
    ctx.font=font(unit*1.07);
    ctx.fillStyle='#06101e';
    ctx.globalAlpha=1-.6*lift;
    for(let i=0;i<14;i++) ctx.fillText('#',x+(1+i*.58)*unit,ground+.1*unit);
    ctx.globalAlpha=1;
    const warm=bell((x+5*unit-W*.5)/(.26*W),0);
    const silver=rgb(blend([183,211,235],[255,226,177],warm*.82));
    const shade=rgb(blend([91,131,171],[185,134,91],warm*.78));
    function spot(col,row,ch,ink) {
      const px=x+col*unit, py=y+row*unit;
      ctx.fillStyle='#0c192a';
      ctx.fillRect(px-.35*unit,py-.53*unit,.7*unit,1.06*unit);
      ctx.fillStyle=ink;
      ctx.fillText(ch,px,py);
    }
    // Уши отклоняются назад в полёте и распрямляются при посадке.
    for(const ear of [0,1]){
      for(let j=1;j<=5;j++){
        const lean=.2+.31*(1-ear)+.44*lift+.06*sin(phase*PI*2);
        const col=(14+ear*2)*stretch-j*lean;
        const row=1-j*(1-.28*lift);
        spot(col,row,j===5?'*':'\\',j===5?'#7594af':silver);
        if(j<5)spot(col+.48,row,'|',shade);
      }
    }
    winterCoat.forEach((line,j)=>{
      for(let i=0;i<line.length;i++){
        const c=line[i];
        if(c===' ') continue;
        const eye=j===1 && i===16;
        const color=eye?'#080b10':c==='*'||c==='@'?'#f4faff':j>=5||c==='%'?shade:silver;
        spot(i*stretch,j+(i<11 ? lift*.48 : 0),eye?'@':c,color);
        if (eye) {
          ctx.fillStyle='#ffedab';
          ctx.fillText('.',x+i*stretch*unit,y+(j-.32)*unit);
        }
      }
    });
    // Согнутая лапа состоит из двух отрезков. У длинного толчка
    // добавляются промежуточные знаки, чтобы контур не разрывался.
    function leg(x0,y0,x1,y1,x2,y2,ink) {
      function segment(ax,ay,bx,by){
        const steps=Math.ceil(hypot(bx-ax,by-ay)/.55);
        for(let i=0;i<steps;i++){
          spot(mix(ax,bx,i/steps),mix(ay,by,i/steps),bx<ax?'/':'\\',ink);
        }
      }
      segment(x0,y0,x1,y1);
      segment(x1,y1,x2,y2);
      spot(x2,y2,'#',silver);
      spot(x2+.54,y2,'+',silver);
    }
    const push=lift*(1-air)*1.69, reach=lift*air*2.22;
    leg(3.9,5.6,2.7-2*push,7-.7*lift,5-6.1*push,7.6-lift,shade);
    leg(7.5,4.7,7.2+reach,6.25,8.2+2.7*reach,7.6-lift,shade);
    ctx.restore();
  }



  function launch(x, y) {
    const r = Math.random;
    const manual = x !== undefined;
    const right = manual ? x < .5 : r() < .5;
    const origin = manual ? x : right ? .13 : .87;
    const startY = manual ? y : .018 + .052*r();
    star = {
      start:time, life:manual ? 1.65 : 1.5 + 1.5*r(), manual,
      x:origin, travel:(right ? .87 : .13) - origin, y:startY,
      slope:manual ? clamp(.28 - startY, -.18, .16) : .16 + .095*r(),
      arc:.035*r(),
      specks:Array.from({length:54}, () => [r(), r()-.5, r()])
    };
    nextStar = time + 90 + 150*r();
  }

  screen.addEventListener('click', event => {
    if (!tent || dirty) return;
    if (caughtPointer !== null) {
      caughtPointer = null;
      return;
    }
    if (startle(event)) return;
    const box = screen.getBoundingClientRect();
    const u = (event.clientX-box.left)/box.width, v = (event.clientY-box.top)/box.height;
    const x = u*cols - .5, y = v*rows - .5;
    const t = clamp(1 - (tent.ty-y)/tent.h);
    const flameRow = base-round(y);
    const flameCol = round(x)-cx+glowWidth;
    const onFlame = flameCol>=0 && flameCol<stride && heatMap[flameRow*stride+flameCol]>0;
    const onTree = treeAt[round(y)*cols+round(x)];
    if (guitarHit(u,v)) {
      strumAt=time;
      activeUntil=max(activeUntil,time+1.8);
    } else if (y >= tent.ty-tent.h-1 && y <= tent.ty+2 &&
        x >= tent.tx-tent.back-tent.front*t-2 && x <= tent.tx+tent.front*t+2) {
      lamp = !lamp;
      // Меняется только кэш пейзажа, время и положение снежинок сохраняются.
      landscape();
    } else if (onFlame || (!onTree && abs(x-cx)<fireW*1.25 && y>base-1.3*fireH && y<base+.3*fireH)) {
      puffAt = time;
      puffSide = x > cx ? -1 : 1;
      scatter(1);
      activeUntil = max(activeUntil,time+2.6);
    } else if (!shakeTree(x,y)) {
      if (v>=.48 || v*H>=skyline[floor(u*cols)]) return;
      launch(u,v);
      activeUntil = max(activeUntil,time+5);
    }
    if (!frame) resume();
  });

  // Бег в два такта: лапы подбираются под живот и вытягиваются в прыжке.
  const fur = [
    '            +####+ ',
    '           /%@@@%#\\',
    '   /|      ##+*#%@@%',
    '  /##       : :#%@@#',
    ' +@%##   +##+ /%@%/',
    '.#**%####%@@%#%@/  ',
    '   +***%%#@@%#     ',
    '     :*++*##/      '
  ];
  function squirrel(progress) {
    const unit = min(dy*.79,W*.017);
    const step = runner.elapsed*4.85*2*PI;
    const leap = .5-.5*cos(step);
    const x = W+unit - progress*(W+14*unit) + .48*unit*sin(step);
    const ground = H*.969 + unit*.34*sin(progress*12);
    const y = ground - (8.5+1.32*leap)*unit;
    runner.left=x-unit; runner.top=y-unit;
    runner.width=14*unit; runner.height=11*unit;
    ctx.save();
    ctx.font = font(unit*1.05);
    const heat = bell((x-W*.5)/(.28*W),0);
    const coat = ['#9a4e2e','#cb6934','#e9984a','#ffd79c','#ffedcd'];
    ctx.fillStyle = '#010918';
    for(let i=0;i<14;i++) ctx.fillText('#',x+i*unit*.61,ground+.22*unit);
    // Тёмный фон только в занятых ячейках прячет светлые знаки снега.
    for (let j=0;j<fur.length;j++) {
      for (let i=0;i<fur[j].length;i++) {
        if (fur[j][i]===' ') continue;
        const swing = tailSwing(i,j);
        ctx.fillRect(x+(i*.61+swing-.35)*unit,y+(j+swing*.55-.55)*unit,.72*unit,1.1*unit);
      }
    }
    function tailSwing(i,j) {
      return (i>=13 || (j<4 && i>8)) ? (6-j)*.12*sin(step-.9) : 0;
    }
    for(let j=0;j<fur.length;j++){
      for(let i=0;i<fur[j].length;i++){
        const ch = fur[j][i];
        if(ch===' ') continue;
        const swing = tailSwing(i,j);
        const eye = j===4 && i===2;
        const tone = eye ? 4 : ch==='*' ? 3 : ch==='@' ? 1 : ch==='+' || ch==='/' ? 2 : 0;
        ctx.fillStyle = coat[tone];
        ctx.globalAlpha = min(1,.84+heat*.15+(tone>1?.15:0));
        ctx.fillText(eye ? '*' : ch,x+(i*.61+swing)*unit,y+(j+swing*.55)*unit);
      }
    }
    ctx.fillStyle='#db8245';
    for(const dir of [-1,1]){
      const root=dir<0?5:10;
      const stretch=dir*(4.5*leap-1.55);
      ctx.fillText(dir<0?'/':'\\',x+(root+stretch*.5)*unit*.61,y+7.75*unit);
      ctx.fillText('#',x+(root+stretch)*unit*.61,y+8.45*unit);
    }
    ctx.restore();
  }

  function shootingStar() {
    if (time >= nextStar) launch();
    if (!star) return;
    const s = star, age = time - s.start;
    if (age > s.life + 3.2) { star = null; return; }
    // Ограничиваем и сами знаки, и ореол ядра видимой частью неба.
    ctx.save();
    ctx.clip(skyMask);
    const progress = age / s.life;
    function trace(u, spread, alpha, head = false) {
      if (u < 0 || u > 1 || alpha < .01) return;
      const x = W * (s.x + s.travel*u);
      const y = H * (s.y + s.slope*u + s.arc*u*u) + spread*dy;
      const column = floor(x/dx);
      const limit = min(skyline[column], skyline[column-1] ?? H, skyline[column+1] ?? H);
      ctx.globalAlpha = clamp(alpha * min(1,s.manual ? 1 : u*7,(1-u)*7) * clamp((limit-y)/size - .7));
      if (!ctx.globalAlpha) return;
      ctx.fillStyle = head ? '#ffffff' : '#c9e8ff';
      ctx.fillText(head ? '*' : pick('..:+*',alpha),x,y);
      if (head) glow(ctx,x,y,3*size,3*size,'151,213,255',.68);
    }
    const count = max(14, round(.18 * W/dx));
    for (let k=count;k>0;k--) trace(progress-.25*k/count,0,.92*(1-k/count)**1.5);
    for (const [u, drift, sparkle] of s.specks) {
      const lag = age - u*s.life;
      if (lag >= 0) trace(u,drift*lag*1.6,.64*sparkle*clamp(1-lag/3.2)**1.5);
    }
    trace(progress,0,1,true);
    ctx.restore();
  }

  function vapour(x,y,h,delay,ink) {
    ctx.fillStyle = ink;
    for (let i=0;i<22;i++) {
      const v = (time / (h*.19) + i/22) % 1;
      const drift = breeze(x/cols,delay+v) * v*h + sin(9*v-time*1.7)*v;
      ctx.globalAlpha = sin(v*PI) * (.19 + .15*noise(i,5));
      ctx.fillText(i%4 ? '.' : ':',(x+drift+noise(i,8)*v)*dx,(y-h*v)*dy);
    }
    ctx.globalAlpha=1;
  }

  function details() {
    const {x,y,h} = flap;
    for (let j=0;j<h;j++) {
      const v=j/h;
      const drift=v*v*(breeze(x/cols,.09)+.21*perlin(time*1.3,25));
      ctx.fillStyle = lamp ? '#da9c46' : '#596c62';
      ctx.fillText('|',(x+.5+drift)*dx,(y+j+.5)*dy);
    }
    if (mug) vapour(mug.x,mug.y,5.2,.45,'#d7eaff');
    vapour(cx+.5,base-fireH*.74,fireH*.88,.87,'#a4a4b2');
  }
  // У каждого предмета своя локальная сетка, чтобы сохранить мелкие детали
  // при повороте и на узкой поляне.
  let guitar, toolsLayer, strumAt = -10;
  function guitarHit(u,v) {
    const {x,y,angle,unit} = guitar;
    const px=u*W-x, py=v*H-y;
    const across=(cos(angle)*px+sin(angle)*py)/unit;
    const up=(sin(angle)*px-cos(angle)*py)/unit;
    return up>-1 && up<25 && abs(across)<(up<12 ? 6 : 2.4);
  }

  function equipment() {
    const p = portrait;
    const unit = min(H*.0101,W*.015);
    guitar = {x:W*(.737+.085*p), y:H*(.892-.027*p),
      angle:.28-.08*p, unit};
    const left=round(W*.035), top=round(H*.49);
    const g=buffer(W-left,round(.44*H));
    toolsLayer={g,left,top};
    g.translate(-left,-top);
    type(g);
    // Цвет промежутков гасит рисунок снега под предметом.
    function mark(x,y,ch,color,bg) {
      g.fillStyle=bg;
      g.fillRect((x-.33)*16,(y-.51)*16,10.56,16.32);
      g.fillStyle=color;
      g.fillText(ch,16*x,16*y);
    }
    function start(x,y,scale,angle) {
      g.save();
      g.translate(x,y);
      g.rotate(angle);
      g.font=font(16);
      g.scale(scale/16,scale/16);
    }
    const bark='#361d19', steel='#152536';
    // Топор на левом бревне, рукоять уходит вверх вправо.
    const ax=W*(.336-.183*p), ay=H*(.745-.052*p);
    start(ax,ay,min(H*.011,W*.016),-.69+.33*p);
    for(let i=0;i<19;i++){
      const bend=.42*sin(i*.27);
      mark(i*.6,bend-2.7,'#',i>15?'#ffbf6a':'#d18a48',bark);
      mark(i*.6,bend-1.8,'%',i>15?'#9b5325':'#965128',bark);
    }
    const metal=['   ######','   %@@@%#','  /%##%#\\',' /%####%#\\','/+******++\\'];
    metal.forEach((row,j)=>[...row].forEach((ch,i)=>{
      if(ch!==' ') mark((i-5)*.6,j-4.1,ch,
        j===4?'#ffe4ae':i>6?'#aed0df':'#6585a1',steel);
    }));
    g.restore();

    // Ручная пила лежит на снегу перед левым бревном.
    start(W*(.196-.127*p),H*(.855-.035*p),min(.011*H,.013*W),.12);
    for(let i=0;i<27;i++){
      const x=i*.6;
      mark(x,2.1,':','#142235','#060e1d');
      if(i<14)mark(x,-1,'%', '#8298ae',steel);
      mark(x,0,i%5?'#':'%',i>15?'#dbc29c':'#a2bbcc',steel);
      mark(x,.95,i%2?'/':'\\','#c1ccce',steel);
    }
    [' +#######','/#%   @#','|#   ##','\\%####/','  ###'].forEach((row,j)=>{
      [...row].forEach((ch,i)=>{
        if(ch!==' ')mark((i-7)*.6,j-2,ch,j<2?'#eea658':'#b16635',bark);
      });
    });
    g.restore();

    // Акустическая гитара. Высота отсчитывается от основания корпуса.
    start(guitar.x,guitar.y,unit,guitar.angle);
    for(let j=0;j<=23;j++){
      const width=[2,5,7,8,8,7,5,4,5,6,6,5,3][j] ?? (j<21?1:2);
      for(let i=-width;i<=width;i++){
        const edge=abs(i)===width;
        let ch=edge?'#':pick('%#:+',noise(i,j));
        let ink=edge?(i<0?'#ffd18a':'#a86438'):i<0?'#e99c4e':'#c37737';
        let bg='#613014';
        if(j>=13){
          ch=j>=21?'%':j%2?'|':'#';
          ink=j>=21?'#d48c50':'#a86437';
          bg='#22181a';
        }
        const ring=hypot(i*.6,j-8);
        if(ring<2.1){
          ch=ring>1.45?'*':' ';
          ink='#ffcb74';
          bg='#120d14';
        }
        if(j===3 && abs(i)<5){ ch='#'; ink='#381a15';bg='#241513'; }
        mark(i*.6,-j,ch,ink,bg);
      }
      if(j>=21)for(const d of [-1,1])mark(d*1.86,-j,'+','#dfded0',steel);
    }
    g.restore();
  }

  function drawEquipment() {
    const {g,left,top}=toolsLayer;
    ctx.drawImage(g.canvas,left,top);
    const {x,y,angle,unit}=guitar;
    const elapsed=time-strumAt;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.font=font(16);
    ctx.scale(unit/16,unit/16);
    for(let k=0;k<3;k++){
      const strength=exp(-3.1*max(0,elapsed-.05*k));
      const swing=elapsed>.05*k ? strength*sin((elapsed-.05*k)*(43+4*k)) : 0;
      ctx.fillStyle=elapsed>.05*k && strength>.12?'#fff5b9':'#dbbf87';
      for(let j=4;j<=21;j++){
        const offset=(k-1)*.52+1.6*swing*sin(PI*(j-3)/18);
        ctx.fillText('|',16*offset,-16*j);
      }
    }
    ctx.restore();
  }

  function campsite(put, backdrop, lighting) {
    const p = portrait;
    const tx = round(cx - (.233 + .063*p)*cols);
    const ty = round(rows*(.652-.046*p));
    const w = round(min(.119*cols, .19*H/dx));
    const h = max(8,round(min(.149*rows,1.08*w)));
    const snow = [127,168,198], shade = [13,21,32];
    const gold = [255,173,68];
    const n = (i,j) => noise(i+27,j+99);
    const draw = (x,y,ch,c,warm) => put(round(x), round(y),ch,c,warm,true);
    function shadow(x,y,r,tilt) {
      for(let i=-r-2;i<=r+2;i++) {
        for(let j=0;j<=2;j++){
          const a=n(i,j);
          if(hypot(i/(r+3),j/3)<.92+a*.15)
            draw(x+i,y+j+tilt*i, pick('..::+#',a),scale(shade,.4+.4*j+a*.7),[70,42,29]);
        }
      }
    }
    shadow(tx-w*.32,ty,w,0);
    // Двускатная палатка. Конёк уходит влево, вход смотрит на огонь.
    const front = max(4,round(w*.59)), back = w*2-front*2;
    const door = max(3,round(h*.63));
    tent = {tx,ty,back,front,h};
    flap = {x:tx,y:ty-door+1,h:door};
    for (let j=0;j<=h;j++) {
      const t=j/h, span=round(front*t);
      const left=tx-span;
      for(let i=-back;i<=2*span;i++){
        const x=left+i, y=ty-h+j-round(-min(i,0)/max(back,1)*(t*3-1));
        const a=n(i,j), fold=sin(i*1.14+j*.13);
        const seam=i===0||i===2*span||i===-back||j===h;
        const frost=j===0||j===1&&a>.45||j===h&&a>.64;
        const inside= i>=0 && j>h-door && x>tx && x<=tx+round((j-h+door)*.47);
        const lit=bell((x-tx)/(.49*w),(y-ty+2)/(.52*h));
        let color=scale(i<0?[68,88,60]:[120,121,59],.7+.35*a+.19*fold);
        color=lamp ? blend(color,gold,.67*lit) : blend(scale(color,.58),[38,66,73],.52);
        let ch=seam?(i===2*span?'\\':'/'):pick('::+#%/|\\',a);
        if(seam) color=scale(color,1.48);
        if(frost){ch=pick('*+#%',a);color=scale(snow,.77+.22*a)}
        if(inside){ch=pick('#%@@',a);color=lamp ? [255,218,122] : [5,13,22]}
        if(x===tx&&j>h-door) ch=' ';
        draw(x,y,ch,color);
      }
    }
    for(const dir of [-1,1]){
      const x=dir<0?tx-back:tx;
      const len=front+max(3,round(w*.34));
      for(let j=2;j<h;j++) draw(x+dir*len*j/h,ty-h+j,dir<0?'/':'\\',[82,111,129]);
      draw(x+dir*len,ty,'|',[158,147,111]);
    }
    for(let i=-front-back;i<front;i++){
      const a=n(i,11);
      if(abs(i)>door*.45)draw(tx+i,ty+1-round(a*1.3),pick(':+*%',a),scale(snow,.52+.44*a));
    }
    if(lamp) for(const g of [backdrop,lighting]){
      glow(g,(tx+1)*dx,(ty-1)*dy,front*dx*1.38,door*dy,'255,150,29',.6);
      glow(g,(tx+3)*dx,(ty+2)*dy,front*dx*1.35,3.8*dy,'255,157,48',.55);
    }
    for(let k=0;k<6;k++){
      const x=tx+3+k*(cx-tx)*.127, y=ty+2+k*.65+k%2;
      draw(x,y,'%',shade,[47,26,18]);
      draw(x,y+1,':',shade,[70,40,25]);
      draw(x+1,y,'.',snow,[247,180,92]);
    }

    function bench(side, distance, level, length, radius, slope) {
      const x=round(cx+side*distance*cols),y=round(level*rows);
      const r=radius;
      shadow(x,y+r,length,slope);
      for(let i=-length;i<=length;i++){
        const u=(i+length)/(length*2), kink=sin(i*.46)*.26;
        for(let j=-r;j<=r;j++){
          const a=n(i,j), v=j/r;
          const ridge = n(round(i/5),j)*.4+a*.25;
          const b=.65-.57*v+ridge;
          const frost=j===-r&&(u<.22||u>.79||a>.86);
          const ch=frost?pick('*#%',a):pick(':#%|/\\#',a);
          const cold=frost?snow:scale([104,57,32],b);
          const warm=frost?[255,216,151]:scale([200,90,30],b*(.91-side*(u-.5)*.49));
          draw(x+i,y+j+slope*i+kink,ch,cold,warm);
        }
      }
      const end=x+length, ey=y+slope*length;
      for(let i=-2*r;i<=2*r;i++)for(let j=-r;j<=r;j++){
        const d=hypot(i/(r*1.55),j/r);
        if(d>1.08)continue;
        const b = d > .96 ? .33 : d < .21 ? .55 : d < .46 ? 1.18 : d < .7 ? .59 : 1.06;
        draw(end+i,ey+j,d>.96?'#':d<.46?'@':d<.7?'%':'@',scale([185,113,61],b),scale([255,159,68],b));
      }
      if(side>0&&length>=4){
        const mx=x-round(length*.55),my=round(y+slope*(mx-x))-r;
        draw(mx,my-1,'@',[216,232,245],[229,192,142]);
        draw(mx+1,my-1,'#',[162,180,215],[175,128,85]);
        draw(mx+2,my-1,'@',snow,[243,177,107]);
        draw(mx,my-2,'#',[209,234,244],[255,227,170]);
        draw(mx+1,my-2,'#',[181,208,225],[231,211,172]);
        mug={x:mx+1,y:my-2};
      }
    }
    mug=null;
    const r=max(2,round(rows*.03 - p*.91));
    bench(-1,.193+.146*p,.763-.058*p,round(cols*(.077-.009*p)),r,.067);
    bench(1,.228+.13*p,.786,round(cols*(.092-.034*p)),r+1,.139);
    if(p<.46){
      const x=round(cx+cols*.208),y=round(rows*.681);
      shadow(x,y+1,7,0);
      for(let j=0;j<3;j++)for(let i=0;i<5-j;i++){
        const xx=x-6+i*2+j;
        for(let k=6;k>0;k--)draw(xx+k,y-j-k*.23,'#',[99,58,38],[146,69,32]);
        draw(xx,y-j,'@',[168,101,54],[236,130,52]);
      }
    }
  }

  function landscape() {
    forest = [];
    skyline = new Float32Array(cols).fill(H);
    dust.length = 0;
    let tree = null;
    const cells = new Array(cols * rows);
    const rand = random(1837);
    function put(x, y, ch, cold, warm = null, ground = false) {
      if (x >= 0 && x < cols && y >= 0 && y < rows) {
        cells[y * cols + x] = { ch, cold, warm, ground, tree };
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

    // Снежные гребни и затенённые кулуары. Координаты вершин заданы
    // относительно просвета между елями, чтобы сохранить их и на телефоне.
    const spanX = min(cols,1.79*H/dx) * (1+.43*portrait);
    const peaks = [
      [-.22,.287,1.05,1.24],[-.145,.243,1.36,1.14],
      [-.075,.14,1.57,1.86-.48*portrait],[-.022,.249,1.6,1.09],
      [.044,.269,1.45,1.5],[.09,.231,1.66,1.1],
      [.163,.281,1.35,1.21],[.217,.206,1.54,1.75]
    ];
    for (let x=0;x<cols;x++) {
      const u=(x-cx)/spanX;
      let ridge=1, summit, peakY;
      for(const [center,alt,left,right] of peaks){
        const edge=alt+abs(u-center)*(u<center?left:right);
        if(edge<ridge){ridge=edge; summit=center; peakY=alt;}
      }
      ridge+=.006*wave(u*114,18)+.012*wave(u*46,23);
      ridge=max(ridge,peakY+abs(u-summit)*.98);
      if(ridge>.56)continue;
      skyline[x]=Math.floor(ridge*H);
      for(let y=Math.ceil(ridge*rows);y<rows*.57;y++){
        const level=y/rows, d=level-ridge, drop=level-peakY;
        const grain=noise(x,y);
        const spine=summit-.12*drop+.006*wave(level*34,8);
        const lit=u>spine;
        const fault=u+(lit?-.39:.47)*drop+.003*wave(47*level,19);
        const folds=.64*wave(fault*93,7)+.36*wave(fault*163,16);
        const cap=clamp(1.17-drop*5.65+.78*folds+.29*grain);
        const edge=exp(-d*110);
        const tone=clamp((lit?.49:.11)+.4*folds+.21*grain+.38*edge);
        const ice=clamp(cap*tone+.18*edge+.41*exp(-drop*15)+portrait*.14*cap);
        const stone=blend([14,31,57],[51,85,127],tone);
        const color=blend(stone,[149,198,235],ice);
        const sign=ice>.58 ? pick('*/%+#',grain) :
          grain<.39 && tone>.22 ? (lit?'\\':'/') : pick('..::+#%',tone*.72+grain*.29);
        put(x,y,sign,blend(color,[34,58,87],clamp((level-.32)*4)));
      }
    }

    const horizon = x => rows * (.591 + .013 * sin(x * .103) + .009 * sin(x * .27)
      - .047 * pow(abs(x - cx) / cx, 1.8));

    // Сначала ствол, затем ярусы снизу вверх. Две стороны ветви растут
    // независимо. Удлинённые лапы загибаются под тяжестью снежных шапок.
    function pine(mid, foot, height, spread, depth, seed) {
      tree = {mid, height, depth, seed, phase:noise(seed,8)*8,
        amp:.67+noise(seed,5)*.64, freq:.26+noise(seed,9)*.35,
        top:foot-height, strips:[], tips:new Map()};
      forest.push(tree);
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
      tree = null;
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
    const left = round((cx - 2.1 * fireW) * dx), top = round((base - 2.1 * fireH) * dy);
    const paper = buffer(W - 2 * left, round((base + 1) * dy) - top);
    paper.drawImage(still.canvas, -left, -top);
    paper.globalAlpha = .8;
    paper.drawImage(layer.canvas, x0 - left, y0 - top);
    clearSky = { paper, left, top };
    campsite(put,still,layer);
    treeAt = new Array(cols*rows);
    for(const t of forest){
      t.shaken=-10;
      t.snowCells=[];
      t.left=W; t.right=0;
      t.upper=max(0,floor(t.top*dy)-size);
      t.stop=min(t.top+t.height,max(rows*.52,t.top+.78*t.height));
    }
    cells.forEach(({tree:t},i)=>{
      if(!t)return;
      const x=i%cols,y=floor(i/cols);
      treeAt[i]=t;
      t.snowCells.push(i);
      if(!t.tips.size)t.stop=max(t.stop,y+1);
      skyline[x]=min(skyline[x],y*dy);
      if(y>=t.stop)return;
      t.left=min(t.left,floor(x*dx)-size);
      t.right=max(t.right,round(x*dx)+2*size);
      t.tips.set(y,x);
    });
    // Общая граница гор и деревьев также используется при нажатии на небо.
    skyMask = new Path2D();
    for (let x=0; x<cols; x++) {
      const left = round(x*dx);
      skyMask.rect(left, 0, round((x+1)*dx)-left, floor(skyline[x]));
    }
    forest=forest.filter(t=>t.tips.size);
    for(const t of forest){
      const cache=t.cache=buffer(t.right-t.left,Math.ceil(t.stop*dy)+size-t.upper);
      cache.translate(-t.left,-t.upper);
      type(cache);
      for(const y of t.tips.keys()){
        const a=round(y*dy)-t.upper;
        const weight=clamp((t.stop-y)/(t.stop-t.top))**1.65;
        t.strips.push([y,a,round((y+1)*dy)-t.upper,weight]);
      }
    }
    type(layer);
    type(still);
    cells.forEach(({ ch, cold, warm, ground, tree:t }, i) => {
      if (ch === ' ') return;
      const x = i % cols, y = floor(i / cols);
      const px = (x + .5) * dx - ox, py = (y + .5) * dy - oy;
      const ink = rgb(cold);
      if(t && y<t.stop){
        letter(t.cache,x,y,ch,ink);
        return;
      }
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
    glowWidth = Math.ceil(2.1 * fireW);
    stride = 2 * glowWidth + 1;
    heatMap = new Float32Array(stride * Math.ceil(2.1 * fireH));
    aura = buffer(size * 5, size * 5);
    glow(aura, 2.5 * size, 2.5 * size, 2.5 * size, 2.5 * size, '255,85,5', .127);
  }

  function flames(t, flare, puff) {
    heatMap.fill(0);
    // Возмущения проходят от основания к кончику. У каждого языка свои
    // скорость потока, длина и изгиб, общий ветер сильнее вверху.
    for (const [x0, lean, h, width, id] of tongues) {
      const height = h * (1 + .21 * wave(t * 2.26, id) + .108 * wave(t * 4.7, id + 23)
        + flare * .22 + puff * .46);
      const shift = puffSide * puff * .43 + .19 * breeze(.5,.16) + .125 * wave(t * 1.28, 186);
      const speed = 4.93 + id * .021;
      for (let j = 0; j <= fireH * height; j++) {
        const y = j / fireH, v = y / height;
        const flow = t * speed - y * 9;
        const curl = .174 * sin(flow + id) + .091 * sin(flow * 1.47 + id * 3)
          + .133 * wave(t * 3.17 - y * 3, id + 5);
        const mid = x0 + v * (lean + curl) + y * shift;
        const radius = width * (1 + .26*puff) * pow(1 - v, .71) * (1 + (.095 + .21 * v) * sin(flow * 1.38 + id)
          + v * .32 * sin(flow * 2.17 + id * 2)) + .028;
        const left = Math.ceil((mid - radius) * fireW);
        const right = floor((mid + radius) * fireW);
        for (let i = left; i <= right; i++) {
          const z = abs(i / fireW - mid) / radius;
          const grain = .043 * sin(i * 3.4 + flow * 1.37 + id) + .066 * (noise(i, j) - .5);
          const power = .07 + (.91 - .41 * v) * (1 - z * z) - .26 * v
            + grain + .087 * sin(1.65 * flow + i * .53) + flare * .11 + puff * .17;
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

  // Короткий веер у самых углей, отдельно от лёгких искр над пламенем.
  const spray = [];
  function scatter(strength) {
    const r=Math.random;
    const count=round(64*strength);
    for(let i=0;i<count;i++){
      const side=r()<.5?-1:1;
      const speed=.72+r()*2.2;
      spray.push({
        x:side*(.2+.88*r()), y:-.195+.11*r(), age:-r()*.21,
        vx:side*speed+.12*puffSide, vy:.39+1.11*r(), life:.35+.64*r(),
        hot:.62+.38*r(), drag:.7+r()
      });
    }
    if(spray.length>180)spray.splice(0,spray.length-180);
  }

  function coalSparks(dt) {
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    for(let i=spray.length-1;i>=0;i--){
      const s=spray[i];
      s.age+=dt;
      if(s.age<0)continue;
      const a=s.age/s.life;
      if(a>=1 || s.y<-.24){spray.splice(i,1);continue;}
      s.vx*=exp(-s.drag*dt);
      s.x+=s.vx*dt;
      s.vy-=dt*2.05;
      s.y+=s.vy*dt;
      const x=(cx+.5+s.x*fireW)*dx, y=(base+.5-s.y*fireH)*dy;
      const hot=s.hot*(1-a);
      ctx.globalAlpha=clamp(hot*2.7);
      ctx.drawImage(aura.canvas,x-1.6*size,y-1.6*size,3.2*size,3.2*size);
      ctx.fillStyle=ramp[round(52*hot)];
      ctx.fillText(hot>.71?'*':hot>.4?'+':'.',x,y);
    }
    ctx.restore();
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

  function snow(dt, front) {
    const tile = size * 3;
    for (const s of flakes) {
      if ((s.depth === 2) !== front) continue;
      const turn = sin(time * s.sway + s.phase);
      const driftWind = breeze(s.x, .58 - .22*s.depth) + .18 * sin(7 * s.y + .86 * time) + .08 * cos(13 * s.x - .64 * time);
      s.x += dt * s.speed / aspect * (driftWind + s.drift + .265 * turn);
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
    equipment();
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
    if (age >= 0 && age < dt) scatter(.43);
    const flare = exp(-((age / (age < 0 ? .162 : .48)) ** 2));
    const elapsed = time - puffAt;
    const puff = (1 - exp(-elapsed * 17)) * exp(-elapsed * elapsed * 1.65);
    const sparkWind = breeze(.5,.32) + 2.4 * puffSide * puff;
    const heat = .804 + .055 * wave(time * 3.54, 6) + .051 * wave(time * 6.47, 2) + .193 * flare + .32 * puff;
    ctx.drawImage(still.canvas, 0, 0);
    ctx.globalAlpha = clamp(heat * FIRE_BRIGHTNESS);
    ctx.drawImage(light.layer.canvas, light.x0, light.y0);
    ctx.globalAlpha = 1;
    shootingStar();
    branches(dt);
    details();
    drawEquipment();
    snow(dt, false);
    flames(time, flare, puff);
    embers(dt, sparkWind, flare + 1.8*puff);
    coalSparks(dt);
    wildlife(dt);
    snow(dt, true);
    if (!reduced.matches || time < activeUntil) frame = requestAnimationFrame(draw);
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
