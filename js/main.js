import { ICONS } from './icons.js';

/* =========================================================
 * 背景グリッド
 * ========================================================= */
(() => {
    const canvas = document.getElementById('grid-canvas');
    const ctx = canvas.getContext('2d');
    const CELL = 40;
    let w, h, cols, rows;

    function resize() {
        w = canvas.width = window.innerWidth;
        h = canvas.height = window.innerHeight;
        cols = Math.ceil(w / CELL) + 1;
        rows = Math.ceil(h / CELL) + 1;
    }
    resize();
    window.addEventListener('resize', resize);

    let time = 0;
    function draw() {
        time += 0.003;
        ctx.clearRect(0, 0, w, h);
        for (let x = 0; x < cols; x++) {
            for (let y = 0; y < rows; y++) {
                const n = Math.sin(x * 0.3 + time) * Math.cos(y * 0.3 + time * 0.7);
                const a = 0.05 + Math.max(0, n) * 0.16;
                ctx.fillStyle = (x + y) % 2 ? `rgba(127,245,216,${a})` : `rgba(255,158,207,${a})`;
                ctx.beginPath();
                ctx.arc(x * CELL, y * CELL, 1.1, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        requestAnimationFrame(draw);
    }
    draw();
})();

/* =========================================================
 * アイコン
 * ========================================================= */
for (const el of document.querySelectorAll('[data-icon]')) {
    const d = ICONS[el.dataset.icon];
    if (d) el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
}

/* =========================================================
 * カバーと丸の物理
 *  - 丸はボタンの少し手前の面を落ちる。閉じたカバーには当たらない
 *  - カバーはヒンジのピンを軸に傾き、開いている間だけ下の縁が
 *    「坂」になって丸を受け止める
 *  - VRoid Hub のカバーの穴に丸が転がり込むとクリア
 * ========================================================= */
const OPEN_DEG = 9;          // カバーの開き角
const ACTIVE = 0.6;          // これ以上開いていれば当たり判定あり
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const field = document.getElementById('playfield');
const list = document.getElementById('link-list');
const slot = document.getElementById('marble-slot');
const marbleEl = document.getElementById('marble');
const gate = document.getElementById('ar-gate');

const cards = [...list.querySelectorAll('.link-button')].map((a) => ({
    a,
    key: a.dataset.key,
    win: a.querySelector('.win'),
    cover: a.querySelector('.cover'),
    sign: a.dataset.hinge === 'r' ? -1 : 1,
    hole: a.dataset.hole ? parseFloat(a.dataset.hole) : null,
    want: 0,        // 0 or 1
    open: 0,        // 0..1 (spring)
    vel: 0,
    lip: null,      // {ax, ay, bx, by} フィールド座標
}));

/* ---- 開閉の入力 ---- */
let playing = false;
for (const c of cards) {
    c.a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') c.want = 1; });
    c.a.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') c.want = 0; });
    c.a.addEventListener('focus', () => { c.want = 1; });
    c.a.addEventListener('blur', () => { c.want = 0; });
    // タッチ: 丸が落ちている間は「押している間だけ開く」。リンクには飛ばない
    c.a.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' && playing) { c.want = 1; c.touching = true; }
    });
    const release = () => { if (c.touching) { c.want = 0; c.touching = false; } };
    c.a.addEventListener('pointerup', release);
    c.a.addEventListener('pointercancel', release);
    c.a.addEventListener('contextmenu', (e) => { if (playing) e.preventDefault(); });
    c.a.addEventListener('click', (e) => {
        if (playing && c.lastTouchPlay) e.preventDefault();
    });
    c.a.addEventListener('pointerdown', (e) => { c.lastTouchPlay = e.pointerType !== 'mouse' && playing; });
}

/* ---- レイアウト計測 ---- */
let W = 0, R = 0, fieldBottom = 0, slotPos = { x: 0, y: 0 };
function measure() {
    const fr = field.getBoundingClientRect();
    const lr = list.getBoundingClientRect();
    W = lr.width;
    R = Math.round(W * 0.028);
    field.style.setProperty('--marble', `${R * 2}px`);
    const sr = slot.getBoundingClientRect();
    slotPos = { x: sr.left + sr.width / 2 - fr.left, y: sr.top + sr.height / 2 - fr.top };
    fieldBottom = lr.bottom - fr.top;
    for (const c of cards) {
        const r = c.win.getBoundingClientRect();
        c.rect = { x: r.left - fr.left, y: r.top - fr.top, w: r.width, h: r.height };
    }
}

function updateLip(c) {
    const { x, y, w, h } = c.rect;
    const ang = (c.sign * OPEN_DEG * c.open * Math.PI) / 180;
    const px = c.sign > 0 ? x : x + w;    // ピン（上の角）
    const py = y;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    const rot = (qx, qy) => {
        const dx = qx - px, dy = qy - py;
        return [px + dx * cs - dy * sn, py + dx * sn + dy * cs];
    };
    // a = ピン側, b = 自由端（下がる側）
    const [ax, ay] = rot(c.sign > 0 ? x : x + w, y + h);
    const [bx, by] = rot(c.sign > 0 ? x + w : x, y + h);
    c.lip = { ax, ay, bx, by };
}

/* ---- 丸 ---- */
const ball = { x: 0, y: 0, vx: 0, vy: 0, spin: 0, state: 'idle', t: 0 };

function placeIdle() {
    ball.x = slotPos.x;
    ball.y = slotPos.y;
    ball.vx = ball.vy = 0;
    ball.spin = 0;
    ball.state = 'idle';
    marbleEl.classList.add('is-idle');
    marbleEl.style.opacity = '1';
    marbleEl.style.scale = '1';
    playing = false;
    document.body.classList.remove('is-playing');
}

function drop() {
    if (ball.state !== 'idle') return;
    measure();
    ball.state = 'fall';
    ball.t = 0;
    ball.vx = 0;
    ball.vy = 0;
    marbleEl.classList.remove('is-idle');
    playing = true;
    document.body.classList.add('is-playing');
    document.body.classList.remove('marble-hint');
}
slot.addEventListener('click', drop);

function lose() {
    ball.state = 'lost';
    ball.t = 0;
}

function step(dt) {
    const G = W * 1.35;               // 重力（幅基準なので画面サイズに依らず同じ動き）
    const VMAX = W * 0.95;
    const AIR = 4.0;                  // 空中の横方向の減衰（ふわっと落ちる）
    const ROLL_MAX = W * 0.32;        // 坂を転がる最高速度

    ball.vy = Math.min(ball.vy + G * dt, VMAX);
    let onLip = null;

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    for (const c of cards) {
        if (c.open < ACTIVE) continue;
        const { ax, ay, bx, by } = c.lip;
        const ex = bx - ax, ey = by - ay;
        const len = Math.hypot(ex, ey);
        const tx = ex / len, ty = ey / len;
        // 上向きの法線
        let nx = ty, ny = -tx;
        if (ny > 0) { nx = -nx; ny = -ny; }
        const s = (ball.x - ax) * tx + (ball.y - ay) * ty;
        const sc = Math.max(0, Math.min(len, s));
        const qx = ax + tx * sc, qy = ay + ty * sc;
        const dx = ball.x - qx, dy = ball.y - qy;
        const d = Math.hypot(dx, dy);
        const side = dx * nx + dy * ny;            // 縁より上なら正
        if (d >= R || side < -R * 0.25) continue;  // 片側だけ当たる床
        let mx = nx, my = ny;
        if (s < 0 || s > len) { mx = dx / (d || 1); my = dy / (d || 1); }
        ball.x += mx * (R - d);
        ball.y += my * (R - d);
        const vn = ball.vx * mx + ball.vy * my;
        if (vn < 0) {
            const bounce = vn < -W * 0.25 ? -vn * 0.28 : 0;
            ball.vx += mx * (bounce - vn);
            ball.vy += my * (bounce - vn);
        }
        if (s >= 0 && s <= len) {
            onLip = c;
            // 転がり（速すぎないように）
            const vt = ball.vx * tx + ball.vy * ty;
            const lim = Math.max(-ROLL_MAX, Math.min(ROLL_MAX, vt));
            ball.vx += tx * (lim - vt);
            ball.vy += ty * (lim - vt);
            // 穴
            if (c.hole != null) {
                const hs = c.hole * len;
                if (Math.abs(s - hs) < R * 0.7) return capture(c, ax + tx * hs, ay + ty * hs);
            }
        }
    }

    if (!onLip) ball.vx *= Math.exp(-AIR * dt);
    ball.spin += (ball.vx * dt) / R;

    if (ball.y > fieldBottom + R * 3 || ball.x < -R * 3 || ball.x > W + R * 3) lose();
}

function capture(c, hx, hy) {
    ball.state = 'caught';
    ball.t = 0;
    ball.from = { x: ball.x, y: ball.y };
    ball.to = { x: hx, y: hy - R * 0.2 };
    ball.card = c;
    c.want = 1;
}

/* ---- クリア ---- */
const STORE = 'koton-ar-unlocked';
function unlock(fresh) {
    gate.hidden = false;
    gate.classList.toggle('is-new', fresh);
    cards.find((c) => c.hole != null)?.a.classList.add('is-solved');
    if (fresh) {
        try { localStorage.setItem(STORE, '1'); } catch { /* private mode */ }
        sparkle(ball.to.x, ball.to.y);
        setTimeout(() => gate.scrollIntoView({ behavior: 'smooth', block: 'center' }), 700);
    }
}

function sparkle(x, y) {
    const colors = ['#7ff5d8', '#ff9ecf', '#b9a6ff', '#fff6a8'];
    for (let i = 0; i < 18; i++) {
        const s = document.createElement('i');
        s.className = 'spark';
        const a = (i / 18) * Math.PI * 2;
        const d = 30 + Math.random() * 40;
        s.style.left = `${x - 3}px`;
        s.style.top = `${y - 3}px`;
        s.style.setProperty('--dx', `${Math.cos(a) * d}px`);
        s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
        s.style.setProperty('--c', colors[i % colors.length]);
        field.appendChild(s);
        setTimeout(() => s.remove(), 1000);
    }
}

/* ---- ループ ---- */
let last = performance.now();
function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    tick(dt);
    requestAnimationFrame(frame);
}

function tick(dt) {
    // カバーのばね
    for (const c of cards) {
        if (reduceMotion) {
            c.open = c.want;
        } else {
            const k = 260, damp = 2 * Math.sqrt(k) * 0.62;
            c.vel += (k * (c.want - c.open) - damp * c.vel) * dt;
            c.open += c.vel * dt;
        }
        const deg = c.sign * OPEN_DEG * c.open;
        c.cover.style.transform = `rotate(${deg.toFixed(3)}deg)`;
        c.a.classList.toggle('is-open', c.open > 0.5);
        if (c.rect) updateLip(c);
    }

    if (ball.state === 'fall') {
        const n = 4;
        for (let i = 0; i < n && ball.state === 'fall'; i++) step(dt / n);
    } else if (ball.state === 'lost') {
        ball.t += dt;
        marbleEl.style.opacity = String(Math.max(0, 1 - ball.t * 3));
        if (ball.t > 0.9) { measure(); placeIdle(); }
    } else if (ball.state === 'caught') {
        ball.t += dt;
        const k = Math.min(1, ball.t / 0.45);
        const e = 1 - (1 - k) ** 3;
        ball.x = ball.from.x + (ball.to.x - ball.from.x) * e;
        ball.y = ball.from.y + (ball.to.y - ball.from.y) * e;
        marbleEl.style.scale = String(1 - 0.65 * e);
        if (k === 1 && !ball.done) {
            ball.done = true;
            marbleEl.style.opacity = '0';
            unlock(true);
            setTimeout(() => { ball.card.want = 0; ball.done = false; measure(); placeIdle(); }, 1600);
            ball.state = 'solved';
        }
    } else if (ball.state === 'idle') {
        ball.x = slotPos.x;
        ball.y = slotPos.y;
    }

    marbleEl.style.transform = `translate(${ball.x.toFixed(1)}px, ${ball.y.toFixed(1)}px) rotate(${ball.spin.toFixed(3)}rad)`;
}

function init() {
    measure();
    placeIdle();
    requestAnimationFrame((t) => { last = t; frame(t); });
    try {
        if (localStorage.getItem(STORE) === '1') unlock(false);
    } catch { /* ignore */ }
    // しばらく触られなければ丸がほんのり光ってヒントを出す
    setTimeout(() => { if (ball.state === 'idle') document.body.classList.add('marble-hint'); }, 6000);
}

window.addEventListener('resize', () => { measure(); if (ball.state === 'idle') placeIdle(); });
// フェードイン中の位置ズレを避けるため、アニメーション後に測り直す
window.addEventListener('load', () => setTimeout(measure, 700));
init();

/* =========================================================
 * AR モード（クリア後のおまけ）
 * ========================================================= */
document.getElementById('ar-gate-btn').addEventListener('click', async () => {
    const items = cards.map((c) => ({
        key: c.key,
        label: c.a.querySelector('.link-label').textContent.trim(),
        href: c.a.href,
        color: c.a.style.getPropertyValue('--c').trim(),
        chara: c.a.querySelector('.chara').src,
        icon: ICONS[c.key],
        hinge: c.sign > 0 ? 'l' : 'r',
        win: c.a.dataset.win.split(',').map(Number),
        hole: c.hole,
    }));
    const { openAR } = await import('./ar.js');
    openAR(items);
});

// テスト・デバッグ用の小さな窓口
window.__marble = { cards, ball, drop, measure, tick, placeIdle };
