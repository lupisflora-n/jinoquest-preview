/* Jinoquest 本番の1ページ：動き
   決まりは docs/style_guide.md 5章。見本C（concepts/build.py の opsOf・runYoin）の動きを引き継ぐ。
   ページの言葉はすべて index.html の中にある。このファイルには言葉を書かない。 */
'use strict';

// 「動きを減らす」設定。押すたびに確かめる（途中で設定を変えても従う）
function reduceMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

// 二つの一行から、残る字（k）・崩れ落ちる字（d）・降りてくる字（i）を決める（最長共通部分列）
function opsOf(a, b) {
  const A = Array.from(a), B = Array.from(b), n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { ops.push(['k', A[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push(['d', A[i]]); i++; }
    else { ops.push(['i', B[j]]); j++; }
  }
  while (i < n) ops.push(['d', A[i++]]);
  while (j < m) ops.push(['i', B[j++]]);
  return ops;
}

// 段（行）の頭に置かない字・終わりに置かない字。止まっている時の並び（ブラウザの line-break: strict）を
// Chromium で測ったもの（2026-11-29）。言葉をこのファイルに書かない決まりのため、字の番号（16進）で書く
function codepoints(list) {
  const set = new Set();
  for (const part of list.split(' ')) {
    const [a, b] = part.split('-').map((h) => parseInt(h, 16));
    for (let c = a; c <= (b || a); c++) set.add(c);
  }
  return set;
}
const NO_START = codepoints('20-21 2c 2e 3a-3b 3f bb 2010 2013 2019 201d 2025-2026 2030 203c 2047-2049 2103 ' +
  '3000-3002 3005 3009 300b 300d 300f 3011 3015 3017 3019 301c 301f 3035 303b 3041 3043 3045 3047 3049 3063 ' +
  '3083 3085 3087 308e 3095-3096 309d-309e 30a0-30a1 30a3 30a5 30a7 30a9 30c3 30e3 30e5 30e7 30ee 30f5-30f6 ' +
  '30fb-30fe 31f0-31ff ff01 ff05 ff09 ff0c ff0e ff1a-ff1b ff1f ff3d ff5d ff60');
const NO_END = codepoints('a5 ab 2018 201c 3008 300a 300c 300e 3010 3014 3016 3018 301d ff04 ff08 ff3b ff5b ff5f');

// 一字ずつの箱に分けると、ブラウザの禁則が効かなくなる。離せない字どうしを一つの箱にまとめ、
// 動く前（'i' を除いた並び）と動いた後（'d' を除いた並び）のどちらでも、止まっている時と同じ所で段が変わるようにする。
// 返すのは tie[j]：j 番目の字を、ひとつ前の字と同じ箱に入れるか
// 決定二十四：さらに、まとまり（data-pa / data-pb の位置で始まる字のかたまり）の中では折らない。
// 字が表の一行にある時は表の切れ目、裏の一行にある時は裏の切れ目を使う（残る字はどちらの切れ目でも折ってよい）
function tiesOf(ops, ph) {
  const n = ops.length, tie = new Array(n).fill(false);
  if (ph) {
    let ai = 0, bi = 0;
    ops.forEach(([t], i) => {
      const startA = t !== 'i' && ph.a.has(ai), startB = t !== 'd' && ph.b.has(bi);
      if (i > 0 && !startA && !startB) tie[i] = true;
      if (t !== 'i') ai++;
      if (t !== 'd') bi++;
    });
  }
  const prev = (i, skip) => { for (let j = i - 1; j >= 0; j--) if (ops[j][0] !== skip) return j; return -1; };
  const next = (i, skip) => { for (let j = i + 1; j < n; j++) if (ops[j][0] !== skip) return j; return n; };
  ops.forEach(([t, c], i) => {
    const cp = c.codePointAt(0);
    if (NO_START.has(cp)) {            // 前の字と離さない
      const near = [t !== 'i' ? prev(i, 'i') : -1, t !== 'd' ? prev(i, 'd') : -1].filter((j) => j >= 0);
      for (let j = Math.min(i, ...near) + 1; j <= i; j++) tie[j] = true;
    }
    if (NO_END.has(cp)) {              // 次の字と離さない
      const near = [t !== 'i' ? next(i, 'i') : n, t !== 'd' ? next(i, 'd') : n].filter((j) => j < n);
      for (let j = i + 1; j <= Math.max(i, ...near); j++) tie[j] = true;
    }
  });
  return tie;
}

// 一行を、一字ずつの箱に並べ直す。離せない字どうしは一つの箱（.tie）にまとめる。
// 止まっている時も動く間も同じ「一字ずつの箱」で並べるので、両方の段（行）の変わり目がそろう
// （止まっている時だけ普通の文にすると、幅の端数の丸め方の違いで、行の端の字が跳ねることがある）
// resting：止まっている時の並び。hide の種類の字（表の時は 'i'、裏の時は 'd'）は、字を入れず幅 0 の箱にして置く。
// こうすると、止まっている時と動き始め・動き終わりの並びが、まったく同じになる（段が跳ねない）
// swap：もとの一行へ戻る時。並びは表→裏のまま（止まっている時と同じ並び）で、去る字と現れる字の役だけを入れ替える
const flip = (t) => (t === 'd' ? 'i' : t === 'i' ? 'd' : t);
function renderChars(vis, ops, resting, hide, swap) {
  const ph = phrasesOf(vis.closest('.yoin'));
  const tie = tiesOf(ops, ph);
  const P = getComputedStyle(vis).writingMode.indexOf('vertical') === 0 ? 'height' : 'width';
  vis.textContent = '';
  let box = null, ai = 0, bi = 0;
  return ops.map(([t, c], i) => {
    // 必ず列を変える所（data-fa / data-fb。入口の縦書き）
    if (ph && ((t !== 'i' && ph.fa === ai) || (t !== 'd' && ph.fb === bi)) && i > 0 && vis.lastChild && vis.lastChild.tagName !== 'BR') {
      vis.appendChild(document.createElement('br'));
      box = null;
    }
    if (t !== 'i') ai++;
    if (t !== 'd') bi++;
    const s = document.createElement('span');
    s.className = resting ? 'ch' : 'ch ' + (swap ? flip(t) : t);
    s.textContent = c;
    if (resting && t === hide) { s.textContent = ''; s.style[P] = '0px'; }
    if (!tie[i] || (vis.lastChild && vis.lastChild.tagName === 'BR')) {
      box = null;
      vis.appendChild(s);
    } else {
      if (!box) {                      // ひとつ前の字ごと、箱に入れる
        box = document.createElement('span');
        box.className = 'tie';
        const before = vis.lastChild;
        vis.replaceChild(box, before);
        box.appendChild(before);
      }
      box.appendChild(s);
    }
    return s;
  });
}
// 一行の切れ目の情報（index.html の data-pa など）。無ければ null（どこでも折る）
function phrasesOf(el) {
  if (!el || el.dataset.pa === undefined) return null;
  const set = (s) => new Set((s || '').split(',').filter(Boolean).map(Number));
  const num = (s) => (s === undefined ? -1 : Number(s));
  return { a: set(el.dataset.pa), b: set(el.dataset.pb), fa: num(el.dataset.fa), fb: num(el.dataset.fb) };
}
// 止まっている時の並び：表裏の二つの一行から作り、見えない側の字は幅 0 の空の箱にする
function renderRest(vis, state) {
  const el = vis.closest('.yoin');
  return renderChars(vis, opsOf(el.dataset.a, el.dataset.b), true, state === 'b' ? 'd' : 'i');
}

// 場面の絵と再生の印が浮かぶ長さ（ミリ秒）。style.css の .frame .thumb と .frame .playmark の transition と同じにする
const NEAR = 900;

// 余韻の変わり方（決定二十一）。一行ごとに、その言葉の景色から動きを選ぶ（index.html の data-motion。理由は tools/build.py の MOTION）。
// どの動きも「残る字は光り、無くなる字は去り、新しい字が現れる」の形は同じ。字の幅の出し入れ（段が跳ねない仕組み）も同じ。
// del：無くなる字（i 番目、r は乱数）／add：新しい字（j 番目）。dur・gap・ease は長さ（ミリ秒）・字ごとのずれ・速さの曲線
const rnd = (a) => (Math.random() - 0.5) * a;
const MOTIONS = {
  fall: {   // 見本C：重さで崩れ落ち、上から降りてくる
    del: () => { const dy = 2.4 + Math.random() * 1.8, dx = rnd(1.2), r = rnd(70);
      return [{ transform: 'translate(0,0) rotate(0deg)', opacity: 1, filter: 'blur(0px)' },
        { transform: `translate(${dx}em,${dy}em) rotate(${r}deg)`, opacity: 0, filter: 'blur(2.5px)' }]; },
    delT: { dur: 1500, gap: 110, ease: 'cubic-bezier(.55,.06,.85,.35)' },
    add: () => [
      { opacity: 0, transform: 'translateY(-1.6em)', filter: 'blur(6px)', textShadow: '0 0 18px rgba(255,255,255,.65)' },
      { opacity: 1, transform: 'translateY(.12em)', filter: 'blur(0px)', textShadow: '0 0 12px rgba(255,255,255,.4)', offset: 0.75 },
      { opacity: 1, transform: 'translateY(0)', filter: 'blur(0px)', textShadow: '0 0 0 rgba(255,255,255,0)' }],
    addT: { dur: 1700, gap: 160, ease: 'cubic-bezier(.2,.7,.2,1)' },
  },
  snow: {   // 初雪：揺れながらゆっくり舞い落ち、新しい字も揺れて降り積もる
    del: () => { const a = rnd(1.4), b = rnd(1.4), r = rnd(50);
      return [{ transform: 'translate(0,0) rotate(0deg)', opacity: 1, filter: 'blur(0px)' },
        { transform: `translate(${a}em,1.3em) rotate(${r / 2}deg)`, opacity: 0.8, filter: 'blur(.6px)', offset: 0.45 },
        { transform: `translate(${b}em,3.2em) rotate(${r}deg)`, opacity: 0, filter: 'blur(1.6px)' }]; },
    delT: { dur: 1700, gap: 70, ease: 'ease-in-out' },
    add: () => { const a = 0.3 + Math.random() * 0.3;
      return [{ opacity: 0, transform: `translate(${a}em,-1.8em) rotate(10deg)`, filter: 'blur(3px)' },
        { opacity: 0.85, transform: `translate(${-a / 2}em,-.6em) rotate(-4deg)`, filter: 'blur(.8px)', offset: 0.6 },
        { opacity: 1, transform: 'translate(0,0) rotate(0deg)', filter: 'blur(0px)' }]; },
    addT: { dur: 1500, gap: 80, ease: 'ease-out' },
  },
  rain: {   // 祈りと雨音：雨粒のようにまっすぐ速く落ち、新しい字も雨のように降って、着いた所でわずかに弾む
    del: () => [{ transform: 'translateY(0) scaleY(1)', opacity: 1 },
      { transform: 'translateY(3.6em) scaleY(1.9)', opacity: 0 }],
    delT: { dur: 750, gap: 55, ease: 'cubic-bezier(.5,0,1,.6)' },
    add: () => [{ opacity: 0, transform: 'translateY(-2.6em) scaleY(1.7)' },
      { opacity: 1, transform: 'translateY(.06em) scaleY(.9)', offset: 0.8 },
      { opacity: 1, transform: 'translateY(0) scaleY(1)' }],
    addT: { dur: 900, gap: 80, ease: 'cubic-bezier(.4,0,.6,1)' },
  },
  road: {   // Suzuki：道を進むように、字は後ろへ流れ去り、新しい字は前から流れてくる
    del: () => [{ transform: 'translateX(0)', opacity: 1, filter: 'blur(0px)' },
      { transform: 'translateX(-2.8em)', opacity: 0, filter: 'blur(2px)' }],
    delT: { dur: 1300, gap: 70, ease: 'cubic-bezier(.5,0,.9,.6)' },
    add: () => [{ opacity: 0, transform: 'translateX(2.6em)', filter: 'blur(3px)' },
      { opacity: 1, transform: 'translateX(0)', filter: 'blur(0px)' }],
    addT: { dur: 1500, gap: 120, ease: 'cubic-bezier(.15,.6,.25,1)' },
  },
  mirror: {   // エンドレス：鏡のように裏返って消え、裏返って現れる。現れる時に一度だけ鈍く光る
    del: () => [{ transform: 'perspective(400px) rotateY(0deg)', opacity: 1 },
      { transform: 'perspective(400px) rotateY(90deg)', opacity: 0 }],
    delT: { dur: 900, gap: 90, ease: 'ease-in' },
    add: () => [{ opacity: 0, transform: 'perspective(400px) rotateY(-90deg)', filter: 'brightness(1)' },
      { opacity: 1, transform: 'perspective(400px) rotateY(0deg)', filter: 'brightness(1.6)', offset: 0.7 },
      { opacity: 1, transform: 'perspective(400px) rotateY(0deg)', filter: 'brightness(1)' }],
    addT: { dur: 1300, gap: 120, ease: 'ease-out' },
  },
  farewell: {   // Sayonara。：落ちずに、その場で静かに薄れて離れていく。新しい字は動かずに滲んで現れる
    del: () => [{ opacity: 1, transform: 'translateY(0)', filter: 'blur(0px)' },
      { opacity: 0, transform: 'translateY(-.35em)', filter: 'blur(4px)' }],
    delT: { dur: 1600, gap: 80, ease: 'ease-in-out' },
    add: () => [{ opacity: 0, filter: 'blur(7px)' }, { opacity: 1, filter: 'blur(0px)' }],
    addT: { dur: 1700, gap: 100, ease: 'ease-in-out' },
  },
  shatter: {   // 絵画 -コンテ：「壊したい」字は一度に砕けて散り、新しい字は筆でなぞるように描かれていく
    del: () => [{ transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1, filter: 'blur(0px)' },
      { transform: `translate(${rnd(3.2)}em,${rnd(3.2)}em) rotate(${rnd(360)}deg) scale(.4)`, opacity: 0, filter: 'blur(2px)' }],
    delT: { dur: 700, gap: 22, ease: 'cubic-bezier(.2,.8,.3,1)' },
    add: () => [{ opacity: 0.2, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)' }],
    addT: { dur: 950, gap: 190, ease: 'ease-in-out' },
  },
  call: {   // 入口：「誰か」の字は奥へ遠ざかり、「あなた」の字は手前から焦点が合う
    del: () => [{ transform: 'scale(1)', opacity: 1, filter: 'blur(0px)' },
      { transform: 'scale(.55)', opacity: 0, filter: 'blur(4px)' }],
    delT: { dur: 1700, gap: 90, ease: 'ease-in' },
    add: () => [{ opacity: 0, transform: 'scale(1.6)', filter: 'blur(7px)' },
      { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' }],
    addT: { dur: 1900, gap: 140, ease: 'cubic-bezier(.2,.7,.2,1)' },
  },
};

async function morph(vis, from, to, onNear, motion) {
  const M = MOTIONS[motion] || MOTIONS.fall;
  const vertical = getComputedStyle(vis).writingMode.indexOf('vertical') === 0;
  const P = vertical ? 'height' : 'width';
  // 並びは、いつも表→裏の向きで作る（止まっている時の並びと同じにして、段が跳ねないように。決定二十四）
  const el = vis.closest('.yoin');
  const back = !!el && from === el.dataset.b && from !== el.dataset.a;
  const base0 = el ? opsOf(el.dataset.a, el.dataset.b) : opsOf(from, to);
  const spans = renderChars(vis, base0, false, null, back);
  const ops = back ? base0.map(([t, c]) => [flip(t), c]) : base0;
  const size = spans.map((s) => s.getBoundingClientRect()[P]);
  const nDel = ops.filter((o) => o[0] === 'd').length;
  const base = 250 + nDel * M.delT.gap + Math.round(M.delT.dur * 0.6);
  const anims = [];
  let k = 0, d = 0, n = 0;
  spans.forEach((s, idx) => {
    const t = ops[idx][0];
    if (t === 'k') {
      anims.push(s.animate([
        { opacity: 1, filter: 'brightness(1)', transform: 'translateY(0)' },
        { opacity: 0.35, filter: 'brightness(1.7)', transform: 'translateY(-2px)', offset: 0.33 },
        { opacity: 1, filter: 'brightness(1)', transform: 'translateY(0)' },
      ], { duration: 2100, delay: 300 + (k++) * 40, easing: 'ease-in-out' }));
    } else if (t === 'd') {
      const wait = 250 + (d++) * M.delT.gap;
      anims.push(s.animate(M.del(), { duration: M.delT.dur, delay: wait, easing: M.delT.ease, fill: 'forwards' }));
      anims.push(s.animate([{ [P]: size[idx] + 'px' }, { [P]: '0px' }],
        { duration: 700, delay: wait + Math.round(M.delT.dur * 0.7), easing: 'ease-in-out', fill: 'forwards' }));
    } else {
      s.style[P] = '0px';
      s.style.opacity = '0';
      const wait = base + (n++) * M.addT.gap;
      anims.push(s.animate([{ [P]: '0px' }, { [P]: size[idx] + 'px' }],
        { duration: 600, delay: wait, easing: 'ease-out', fill: 'forwards' }));
      anims.push(s.animate(M.add(), { duration: M.addT.dur, delay: wait + 150, easing: M.addT.ease, fill: 'forwards' }));
    }
  });
  if (onNear) {
    // 字が変わり終わる NEAR ミリ秒前に知らせる（時計は動きと同じものを使う。動きの速さが変わっても、ずれない）
    const end = Math.max(...anims.map((a) => a.effect.getComputedTiming().endTime));
    const cue = vis.animate([], { duration: 0, delay: Math.max(0, end - NEAR) });
    anims.push(cue);
    cue.finished.then(onNear, () => {});
  }
  await Promise.all(anims.map((a) => a.finished));
}

// 「動きを減らす」設定の時：消えて現れる切り替えだけ
async function fade(vis, state) {
  const out = vis.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
  await out.finished;
  renderRest(vis, state);
  const back = vis.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350 });
  out.cancel();
  await back.finished;
}

async function runYoin(el, onNear) {
  const toB = el.dataset.state !== 'b';
  const from = toB ? el.dataset.a : el.dataset.b;
  const to = toB ? el.dataset.b : el.dataset.a;
  const vis = el.querySelector('.yoin-chars');
  try {
    if (!vis.animate) return;            // 動きの仕組みが無い古いブラウザは、切り替えだけ
    if (reduceMotion()) await fade(vis, toB ? 'b' : 'a');
    else await morph(vis, from, to, onNear, el.dataset.motion);
  } finally {
    // 途中で何が起きても、最後は必ず「行き先の一行」だけが静かに残る
    if (vis.getAnimations) vis.getAnimations().forEach((a) => a.cancel());
    renderRest(vis, toB ? 'b' : 'a');
    el.dataset.state = toB ? 'b' : 'a';
    el.querySelector('.sr').textContent = to;   // 読み上げにも、あとの一行を渡す
  }
}

// 開いた時に、表の一行を一字ずつの箱に並べておく（JS が無い時は、index.html のままの文が見える）
document.querySelectorAll('.yoin-chars').forEach((vis) => renderRest(vis, vis.closest('.yoin').dataset.state));

// 最後の操作がキーボードか、指・マウスか（動画へ移った時の印は、キーボードの時だけ出す。style.css）
addEventListener('keydown', () => { document.documentElement.dataset.input = 'key'; }, true);
addEventListener('pointerdown', () => { document.documentElement.dataset.input = 'pointer'; }, true);

// 動画を流している場面か（流している間は、その場面の余韻を止める。隠れた一行だけが変わらないように）
const isPlaying = (el) => !!el.closest('.frame.playing, .card.playing');
const sceneButtons = (frame) => frame.closest('.scene, .short').querySelectorAll('[data-play], [data-yoin]');

// ほかの場面で流している動画を外し、その場面をもとに戻す（一度に流れるのは1曲だけ）
function stopOthers(except) {
  document.querySelectorAll('.frame.playing, .card.playing').forEach((frame) => {
    if (frame === except) return;
    const player = frame.querySelector('iframe');
    if (player) player.remove();
    frame.classList.remove('playing');
    sceneButtons(frame).forEach((b) => { if (!b.dataset.busy) b.removeAttribute('aria-disabled'); });
  });
}

// 再生を押した時、その時に見えている余韻の一行が、歌詞のボタンへそっと吸い込まれていく（決定二十六）。
// 字の写しを画面の上の薄い層に置き、一字ずつ少しずつずらして歌詞のボタンへ寄せ、小さく薄くして消す。
// 着いたところで、歌詞のボタンがかすかに光る。「動きを減らす」設定では何もしない（一行はそのまま隠れる）
function absorb(frame) {
  const scene = frame.closest('.scene');
  const vis = frame.querySelector('.yoin-chars');
  const target = scene && scene.querySelector('details.lyr summary');
  if (!vis || !target || reduceMotion() || !document.body.animate) return;
  // 今まさに見えている字だけを写す（余韻が動いている途中なら、まだ現れていない字・もう消えた字は外す）
  const seen = [...vis.querySelectorAll('.ch')].filter((s) => s.textContent).map((s) => {
    const r = s.getBoundingClientRect();
    return { s, r, o: Number(getComputedStyle(s).opacity) };
  }).filter(({ r, o }) => o > 0.05 && r.width > 0.5 && r.height > 0.5);
  if (!seen.length) return;
  const tr = target.getBoundingClientRect();
  const tx = tr.left + tr.width / 2, ty = tr.top + tr.height / 2;
  const cs = getComputedStyle(vis);
  const layer = document.createElement('div');
  layer.className = 'yoin-chars yoin-flight';      // 言葉は一行のまま（写しなので、読み上げからは外す）
  layer.setAttribute('aria-hidden', 'true');
  const anims = seen.map(({ s, r, o }, i) => {
    const c = document.createElement('span');
    c.textContent = s.textContent;
    c.style.left = r.left + 'px';
    c.style.top = r.top + 'px';
    c.style.fontSize = cs.fontSize;
    c.style.letterSpacing = cs.letterSpacing;
    c.style.lineHeight = r.height + 'px';
    layer.appendChild(c);
    const dx = tx - (r.left + r.width / 2), dy = ty - (r.top + r.height / 2);
    const sway = (i % 2 ? 1 : -1) * Math.min(18, Math.abs(dy) * 0.08);   // まっすぐではなく、わずかに弧を描いて寄っていく
    return c.animate([
      { transform: 'translate(0,0) scale(1)', opacity: o, filter: 'blur(0px)' },
      { transform: `translate(${dx * 0.35 + sway}px,${dy * 0.3}px) scale(.85)`, opacity: o * 0.85, filter: 'blur(0px)', offset: 0.45 },
      { transform: `translate(${dx}px,${dy}px) scale(.15)`, opacity: 0, filter: 'blur(1.5px)' },
    ], { duration: 1300, delay: i * 45, easing: 'cubic-bezier(.45,0,.7,.2)', fill: 'forwards' });
  });
  document.body.appendChild(layer);
  const glowAt = 1300 * 0.8 + Math.max(0, seen.length - 1) * 45;
  const glow = target.animate([
    { textShadow: '0 0 0 rgba(255,255,255,0)' },
    { textShadow: '0 0 14px rgba(255,255,255,.55)', offset: 0.4 },
    { textShadow: '0 0 0 rgba(255,255,255,0)' },
  ], { duration: 900, delay: glowAt, easing: 'ease-out' });
  Promise.all([...anims, glow].map((a) => a.finished.catch(() => {}))).then(() => layer.remove());
}

// 再生：押した時だけ、その場で YouTube の公式の埋め込みを読み込む（ページを開いただけでは音も読み込みも起きない）
document.querySelectorAll('[data-play]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const frame = document.getElementById(btn.getAttribute('aria-controls'));
    if (frame.classList.contains('playing')) return;
    stopOthers(frame);
    absorb(frame);                               // 隠れる前の一行を写して、歌詞のボタンへ吸い込ませる
    const player = document.createElement('iframe');
    // 決定二十七：YouTube の通常の埋め込み（youtube.com）。プライバシー強化モード（youtube-nocookie）では、
    // 見る人のログインが YouTube に伝わらず「bot ではないことを確認してください」が出やすいため。
    // どのページから開いたか（origin と referrer）も YouTube に渡す（渡さないと再生を断られることがある）
    const origin = /^https?:$/.test(location.protocol) ? '&origin=' + encodeURIComponent(location.origin) : '';
    player.src = 'https://www.youtube.com/embed/' + encodeURIComponent(btn.dataset.play) +
      '?autoplay=1&rel=0&playsinline=1' + origin;
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    const scene = frame.closest('.scene');
    player.title = scene ? scene.querySelector('.title').textContent : btn.textContent.trim();   // 曲名・ショートの題（ページの言葉）
    player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    player.allowFullscreen = true;
    frame.classList.add('playing');
    frame.appendChild(player);
    sceneButtons(frame).forEach((b) => b.setAttribute('aria-disabled', 'true'));   // 押せる場所は残し、キーボードの位置を外さない
    player.focus();                              // キーボードでそのまま再生を操作できるように
  });
});

// 場面の絵：裏の一行へ移り終わってから、絵と再生の印を浮かべ、もとの一行へ戻る時に消す（決定十七・十九）。
// 絵は初めて押された時に読み込む（開いただけでは読み込まない）
function thumbLayer(frame) {
  let layer = frame.querySelector('.thumb');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'thumb';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.backgroundImage = 'url("' + frame.dataset.thumb + '")';
    frame.insertBefore(layer, frame.firstChild);
    void layer.offsetWidth;                      // 置いてから浮かべる（いきなり出ないように）
  }
  return layer;
}
function showThumb(frame, on) {
  if (on) thumbLayer(frame);
  frame.classList.toggle('lit', on);
}

// 札の絵が読めない時は外して、今までの暗い札のまま見せる
document.querySelectorAll('.card .thumb').forEach((img) => {
  if (img.complete && img.naturalWidth === 0) img.remove();   // 読み込みがもう失敗していた
  else img.addEventListener('error', () => img.remove());
});

document.querySelectorAll('[data-yoin]').forEach((btn) => {
  const el = document.getElementById(btn.dataset.yoin);
  const src = document.getElementById(btn.dataset.yoin + '-src');
  btn.addEventListener('click', async () => {
    if (btn.dataset.busy || isPlaying(el)) return;   // 動いている途中と、動画を流している間は受け付けない（何度押しても崩れない）
    btn.dataset.busy = '1';
    btn.setAttribute('aria-disabled', 'true');
    const frame = el.closest('.frame');
    try {
      const toB = el.dataset.state !== 'b';
      if (frame && frame.dataset.thumb) {
        if (toB) thumbLayer(frame);                // 字が変わっている間に、絵を読み込んでおく（まだ見せない）
        else showThumb(frame, false);             // もとの一行へ戻る時は、先に絵を消す
      }
      // 裏の一行へ：字が変わり終わる直前から絵と再生の印を浮かべ、変わり終わる時に浮かび終わる（決定十九・二十）
      await runYoin(el, toB && frame && frame.dataset.thumb ? () => showThumb(frame, true) : null);
    } finally {
      const b = el.dataset.state === 'b';
      if (frame && frame.dataset.thumb) showThumb(frame, b);   // 字が変わり終わってから、絵と再生の印を浮かべる（途中で止まっても、一行とそろう）
      btn.textContent = b ? btn.dataset.labelB : btn.dataset.labelA;
      if (src) src.textContent = b ? el.dataset.srcb : el.dataset.srca;
      delete btn.dataset.busy;
      if (!isPlaying(el)) btn.removeAttribute('aria-disabled');
    }
  });
});

// ページを開いた時（決定二十一）：まだ画面に入っていない区画は薄く隠し、画面に入る時に静かに浮かび上がらせる。
// 「動きを減らす」設定と、見張る仕組みの無い古いブラウザでは、何もしない（そのまま見える）
if (!reduceMotion() && 'IntersectionObserver' in window) {
  const parts = document.querySelectorAll('.works .label, .scene, .shorts .label, .reel, .credits');
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add('unveil');
      en.target.classList.remove('veil');
      io.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  parts.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight) return;            // 開いた時に見えている所は隠さない
    el.classList.add('veil');
    io.observe(el);
  });
}
