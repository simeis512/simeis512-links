/* =========================================================
 * AR モード: 各ボタンを 3D で眺めるおまけ
 *  - ふつうは 3D ビューア（ドラッグで回転・ピンチで拡大）
 *  - 「カメラで見る」: WebXR 対応端末では AR セッション、
 *    それ以外はカメラ映像＋ジャイロで手前に浮かべる
 * ========================================================= */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const CARD_W = 3.4;
const CARD_H = 0.95;
const CARD_D = 0.3;
const PAD = 0.1;

let current = null;

export function openAR(items, startIndex = 0) {
    if (current) return;
    current = new Viewer(items, startIndex);
}

/* ---------- テクスチャ ---------- */
function canvasTex(w, h, draw) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    draw(cv.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
}

function loadImage(src) {
    return new Promise((res, rej) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => res(img);
        img.onerror = rej;
        img.src = src;
    });
}

function labelTex(text) {
    return canvasTex(1024, 256, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#f3f0fc';
        g.font = '500 110px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';
        g.textBaseline = 'middle';
        g.fillText(text, 20, h / 2 + 6);
    });
}

function peekTex(color, ratio) {
    const h = 256, w = Math.round(256 * ratio);
    return canvasTex(w, h, (g) => {
        const grad = g.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, color);
        grad.addColorStop(0.9, '#17142a');
        g.fillStyle = '#17142a';
        g.fillRect(0, 0, w, h);
        g.globalAlpha = 0.45;
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        g.globalAlpha = 0.5;
        g.fillStyle = color;
        for (let y = 8; y < h; y += 24) for (let x = 8; x < w; x += 24) {
            g.beginPath();
            g.arc(x, y, 2.4, 0, Math.PI * 2);
            g.fill();
        }
    });
}

function iconTex(path, color) {
    return canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#1a1530';
        g.fillRect(0, 0, w, h);
        g.translate(w / 2, h / 2);
        g.scale(6, 6);
        g.translate(-12, -12);
        g.fillStyle = color;
        g.fill(new Path2D(path));
    });
}

/* ---------- 1 枚ぶんの 3D ボタン ---------- */
async function buildCard(item) {
    const group = new THREE.Group();
    const color = new THREE.Color(item.color || '#7ff5d8');

    // 本体
    const base = new THREE.Mesh(
        new RoundedBoxGeometry(CARD_W, CARD_H, CARD_D, 6, 0.16),
        new THREE.MeshPhysicalMaterial({
            color: new THREE.Color('#151226').lerp(color, 0.08),
            roughness: 0.55,
            clearcoat: 0.5,
            clearcoatRoughness: 0.3,
        }),
    );
    group.add(base);

    // ふちの光
    const rim = new THREE.Mesh(
        new RoundedBoxGeometry(CARD_W + 0.03, CARD_H + 0.03, 0.04, 4, 0.16),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55 }),
    );
    rim.position.z = -CARD_D / 2 + 0.03;
    group.add(rim);

    const front = CARD_D / 2 + 0.002;
    const [x0, x1] = item.win;
    const winW = (x1 - x0) * CARD_W;
    const winH = CARD_H - PAD * 2;
    const winCx = -CARD_W / 2 + (x0 + x1) / 2 * CARD_W;

    // ラベル
    const labelLeft = x0 > 1 - x1;
    const lab = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6, 0.4),
        new THREE.MeshBasicMaterial({ map: labelTex(item.label), transparent: true }),
    );
    lab.position.set(labelLeft ? -CARD_W / 2 + 0.18 + 0.8 : -CARD_W / 2 + x1 * CARD_W + 0.15 + 0.8, 0, front);
    group.add(lab);

    // のぞき窓の奥
    const win = new THREE.Mesh(
        new THREE.PlaneGeometry(winW, winH),
        new THREE.MeshBasicMaterial({ map: peekTex(item.color, winW / winH) }),
    );
    win.position.set(winCx, 0, front);
    group.add(win);

    // ミニキャラのアクスタ
    const img = await loadImage(item.chara);
    const charaTex = canvasTex(400, 480, (g, w, h) => g.drawImage(img, 0, 0, w, h));
    const ch = 1.25;
    const chara = new THREE.Mesh(
        new THREE.PlaneGeometry(ch * (400 / 480), ch),
        new THREE.MeshBasicMaterial({ map: charaTex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide }),
    );
    const charaX = winCx - winW / 2 + winW * 0.3;
    chara.position.set(charaX, -winH / 2 + ch / 2 - 0.04, front + 0.16);
    group.add(chara);
    const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.26, 0.04, 32),
        new THREE.MeshPhysicalMaterial({ color: '#ffffff', transmission: 1, roughness: 0.1, thickness: 0.05, transparent: true, opacity: 0.5 }),
    );
    stand.position.set(charaX, -winH / 2 - 0.02, front + 0.16);
    group.add(stand);

    // アイコンのコイン
    const coin = new THREE.Group();
    const coinTex = iconTex(item.icon, item.color);
    const coinMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.06, 48),
        [
            new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.3 }),
            new THREE.MeshStandardMaterial({ map: coinTex, metalness: 0.2, roughness: 0.4 }),
            new THREE.MeshStandardMaterial({ map: coinTex, metalness: 0.2, roughness: 0.4 }),
        ],
    );
    coinMesh.rotation.x = Math.PI / 2;
    coin.add(coinMesh);
    coin.position.set(winCx + winW / 2 - winW * 0.22, 0.02, front + 0.22);
    group.add(coin);

    // すりガラスのカバー（ヒンジ＝上の角）
    const sign = item.hinge === 'r' ? -1 : 1;
    const hinge = new THREE.Group();
    hinge.position.set(sign > 0 ? winCx - winW / 2 : winCx + winW / 2, winH / 2, front + 0.4);
    const glass = new THREE.Mesh(
        new RoundedBoxGeometry(winW, winH, 0.05, 4, 0.08),
        new THREE.MeshPhysicalMaterial({
            color: '#ffffff',
            transmission: 1,
            roughness: 0.42,
            thickness: 0.35,
            ior: 1.45,
            attenuationColor: color,
            attenuationDistance: 2.5,
            clearcoat: 1,
            clearcoatRoughness: 0.15,
        }),
    );
    glass.position.set(sign * winW / 2, -winH / 2, 0);
    hinge.add(glass);
    const pin = new THREE.Mesh(
        new THREE.SphereGeometry(0.05, 20, 16),
        new THREE.MeshStandardMaterial({ color: '#e8e4f7', metalness: 0.9, roughness: 0.2 }),
    );
    pin.position.set(sign * 0.09, -0.09, 0.04);
    hinge.add(pin);
    if (item.hole != null) {
        const hole = new THREE.Mesh(
            new THREE.CircleGeometry(0.045, 24),
            new THREE.MeshBasicMaterial({ color: '#7ff5d8' }),
        );
        hole.position.set(sign * winW * item.hole, -winH + 0.09, 0.03);
        hinge.add(hole);
    }
    group.add(hinge);

    // 足元の影
    const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(CARD_W * 1.4, 1.4),
        new THREE.MeshBasicMaterial({
            map: canvasTex(256, 128, (g, w, h) => {
                const rg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
                rg.addColorStop(0, 'rgba(0,0,0,0.45)');
                rg.addColorStop(1, 'rgba(0,0,0,0)');
                g.fillStyle = rg;
                g.fillRect(0, 0, w, h);
            }),
            transparent: true,
            depthWrite: false,
        }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -CARD_H / 2 - 0.35;
    group.add(shadow);

    group.userData = { hinge, sign, coin, chara, open: 0, want: 0, hitTargets: [glass, base, win] };
    return group;
}

/* ---------- ビューア ---------- */
class Viewer {
    constructor(items, index) {
        this.items = items;
        this.index = index;
        this.cache = new Map();
        this.timer = new THREE.Timer();
        this.mode = 'view'; // view | camera | xr
        this.buildDom();
        this.initThree();
        this.show(index);
    }

    buildDom() {
        const el = document.createElement('div');
        el.className = 'ar-view';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-label', 'AR モード');
        el.innerHTML = `
            <div class="ar-loading">LOADING…</div>
            <div class="ar-ui ar-top">
                <div class="ar-title"><small>AR MODE</small><span data-title></span></div>
                <button class="ar-btn" data-close type="button" aria-label="とじる">✕</button>
            </div>
            <p class="ar-hint">ドラッグでくるっと / タップでカバーを開け閉め</p>
            <div class="ar-ui ar-bottom">
                <button class="ar-btn" data-prev type="button" aria-label="まえへ">‹</button>
                <div class="ar-dots">${this.items.map(() => '<i></i>').join('')}</div>
                <button class="ar-btn" data-cam type="button">カメラで見る</button>
                <a class="ar-btn" data-open target="_blank" rel="noopener noreferrer">ひらく ↗</a>
                <button class="ar-btn" data-next type="button" aria-label="つぎへ">›</button>
            </div>`;
        document.body.appendChild(el);
        document.body.style.overflow = 'hidden';
        this.el = el;
        this.$ = (s) => el.querySelector(s);
        this.$('[data-close]').addEventListener('click', () => this.close());
        this.$('[data-prev]').addEventListener('click', () => this.show(this.index - 1));
        this.$('[data-next]').addEventListener('click', () => this.show(this.index + 1));
        this.$('[data-cam]').addEventListener('click', () => this.toggleCamera());
        this.onKey = (e) => {
            if (e.key === 'Escape') this.close();
            if (e.key === 'ArrowLeft') this.show(this.index - 1);
            if (e.key === 'ArrowRight') this.show(this.index + 1);
        };
        window.addEventListener('keydown', this.onKey);
        this.$('[data-close]').focus();
    }

    initThree() {
        const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        r.setPixelRatio(Math.min(2, window.devicePixelRatio));
        r.setSize(innerWidth, innerHeight);
        r.toneMapping = THREE.ACESFilmicToneMapping;
        r.outputColorSpace = THREE.SRGBColorSpace;
        r.xr.enabled = true;
        this.el.prepend(r.domElement);
        this.renderer = r;

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(r);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environmentIntensity = 0.45;
        scene.add(new THREE.HemisphereLight('#c9b6ff', '#1a1530', 0.6));
        const key = new THREE.DirectionalLight('#ffffff', 1.4);
        key.position.set(2, 4, 5);
        scene.add(key);
        this.scene = scene;

        this.stage = new THREE.Group();
        scene.add(this.stage);

        this.camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.01, 100);
        this.resetCamera();

        this.controls = new OrbitControls(this.camera, r.domElement);
        this.controls.enableDamping = true;
        this.controls.enablePan = false;
        this.controls.minDistance = 2.5;
        this.controls.maxDistance = 16;
        this.controls.autoRotate = true;
        this.controls.autoRotateSpeed = 0.8;
        this.controls.target.set(0, 0.1, 0);
        this.controls.addEventListener('start', () => { this.controls.autoRotate = false; });

        // タップでカバー開閉 / 横スワイプで切り替え（カメラモード時）
        this.ray = new THREE.Raycaster();
        let down = null;
        r.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; this.dragFrom = e.clientX; });
        r.domElement.addEventListener('pointermove', (e) => {
            if (this.mode === 'camera' && down && this.dragFrom != null) {
                this.stage.rotation.y += (e.clientX - this.dragFrom) * 0.01;
                this.dragFrom = e.clientX;
            }
        });
        r.domElement.addEventListener('pointerup', (e) => {
            if (!down) return;
            const dx = e.clientX - down.x, dy = e.clientY - down.y;
            if (Math.hypot(dx, dy) < 8 && performance.now() - down.t < 400) this.tap(e);
            down = null;
            this.dragFrom = null;
        });

        this.onResize = () => {
            this.camera.aspect = innerWidth / innerHeight;
            this.camera.updateProjectionMatrix();
            r.setSize(innerWidth, innerHeight);
        };
        window.addEventListener('resize', this.onResize);
        r.setAnimationLoop(() => this.loop());
    }

    resetCamera() {
        // カードの横幅が画面に収まる距離
        const aspect = innerWidth / innerHeight;
        const vfov = THREE.MathUtils.degToRad(this.camera.fov);
        const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
        const dist = Math.max(5.5, (CARD_W * 0.62) / Math.tan(hfov / 2) + 1);
        this.camera.position.set(0, 0.7, dist);
        this.camera.quaternion.identity();
        this.camera.lookAt(0, 0.1, 0);
    }

    tap(e) {
        const g = this.active;
        if (!g) return;
        const rect = this.renderer.domElement.getBoundingClientRect();
        const p = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        this.ray.setFromCamera(p, this.camera);
        if (this.ray.intersectObjects(g.userData.hitTargets, false).length) g.userData.want ^= 1;
    }

    async show(i) {
        const n = this.items.length;
        this.index = (i + n) % n;
        const item = this.items[this.index];
        this.$('[data-title]').textContent = item.label;
        this.$('[data-open]').href = item.href;
        this.el.querySelectorAll('.ar-dots i').forEach((d, j) => d.classList.toggle('is-on', j === this.index));

        const token = (this.token = {});
        if (!this.cache.has(item.key)) this.cache.set(item.key, buildCard(item));
        const g = await this.cache.get(item.key);
        if (token !== this.token) return;
        this.$('.ar-loading')?.remove();
        this.stage.clear();
        g.scale.setScalar(0.001);
        g.userData.pop = 0;
        g.userData.want = 0;
        g.userData.open = 0;
        g.userData.autoOpenAt = this.timer.getElapsed() + 0.8;
        this.stage.add(g);
        this.active = g;
    }

    loop() {
        this.timer.update();
        const dt = Math.min(0.05, this.timer.getDelta());
        const t = this.timer.getElapsed();
        const g = this.active;
        if (g) {
            const u = g.userData;
            if (u.autoOpenAt && t > u.autoOpenAt) { u.want = 1; u.autoOpenAt = 0; }
            u.pop = Math.min(1, u.pop + dt * 2.2);
            const e = 1 + 2.7 * (u.pop - 1) ** 3 + 1.7 * (u.pop - 1) ** 2; // easeOutBack
            g.scale.setScalar(Math.max(0.001, e) * (this.mode === 'xr' ? 0.09 : 1));
            u.open += (u.want - u.open) * Math.min(1, dt * 7);
            u.hinge.rotation.z = -u.sign * 0.32 * u.open;
            u.hinge.rotation.x = -0.75 * u.open;
            u.coin.rotation.y = t * 1.4;
            u.coin.position.y = 0.02 + Math.sin(t * 2) * 0.04;
            u.chara.rotation.y = Math.sin(t * 1.3) * 0.12;
        }
        if (this.mode === 'camera') this.updateGyro();
        else if (this.mode === 'view') this.controls.update();
        this.renderer.render(this.scene, this.camera);
    }

    /* ---------- カメラ / AR ---------- */
    async toggleCamera() {
        if (this.mode !== 'view') return this.stopCamera();
        const btn = this.$('[data-cam]');
        const hint = this.$('.ar-hint');
        try {
            if (navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')) {
                const session = await navigator.xr.requestSession('immersive-ar', {
                    optionalFeatures: ['dom-overlay'],
                    domOverlay: { root: this.el },
                });
                this.mode = 'xr';
                this.renderer.xr.setReferenceSpaceType('local');
                await this.renderer.xr.setSession(session);
                this.stage.position.set(0, -0.1, -0.6);
                session.addEventListener('end', () => this.stopCamera(true));
                btn.classList.add('is-on');
                btn.textContent = 'もどる';
                hint.textContent = 'まわりを見わたしてみてね';
                return;
            }
        } catch (err) {
            console.warn('WebXR AR を開始できませんでした', err);
        }
        // フォールバック: カメラ映像 + ジャイロ
        try {
            if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
                await DeviceOrientationEvent.requestPermission().catch(() => 'denied');
            }
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
            const video = document.createElement('video');
            video.playsInline = true;
            video.muted = true;
            video.srcObject = stream;
            await video.play();
            this.el.prepend(video);
            this.video = video;
            this.mode = 'camera';
            this.el.classList.add('is-camera');
            this.controls.enabled = false;
            this.orient = null;
            this.onOrient = (e) => { this.orient = e; };
            window.addEventListener('deviceorientation', this.onOrient);
            this.camera.position.set(0, 0, 0);
            this.camera.quaternion.identity();
            this.stage.position.set(0, 0, -5.5);
            this.anchored = false;
            btn.classList.add('is-on');
            btn.textContent = 'もどる';
            hint.textContent = 'スマホを動かして見まわしてね / 横ドラッグで回転';
        } catch (err) {
            console.warn(err);
            hint.textContent = 'カメラが使えないみたい…（3D ビューで楽しんでね）';
        }
    }

    updateGyro() {
        const o = this.orient;
        if (!o || o.alpha == null) return;
        const d = THREE.MathUtils.degToRad;
        const scr = d(window.screen?.orientation?.angle ?? window.orientation ?? 0);
        const euler = new THREE.Euler(d(o.beta), d(o.alpha), -d(o.gamma), 'YXZ');
        const q = new THREE.Quaternion().setFromEuler(euler);
        q.multiply(new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)));
        q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -scr));
        if (!this.anchored) {
            // 最初の向きの正面に置く
            const fwd = new THREE.Vector3(0, 0, -5.5).applyQuaternion(q);
            this.stage.position.copy(fwd);
            this.stage.quaternion.copy(q);
            this.anchored = true;
        }
        this.camera.quaternion.copy(q);
    }

    async stopCamera(fromXrEnd) {
        const btn = this.$('[data-cam]');
        if (this.mode === 'xr' && !fromXrEnd) {
            await this.renderer.xr.getSession()?.end();
            return;
        }
        if (this.video) {
            this.video.srcObject?.getTracks().forEach((tr) => tr.stop());
            this.video.remove();
            this.video = null;
        }
        if (this.onOrient) window.removeEventListener('deviceorientation', this.onOrient);
        this.el.classList.remove('is-camera');
        this.mode = 'view';
        this.controls.enabled = true;
        this.stage.position.set(0, 0, 0);
        this.stage.quaternion.identity();
        this.stage.rotation.set(0, 0, 0);
        this.resetCamera();
        this.controls.target.set(0, 0.1, 0);
        btn.classList.remove('is-on');
        btn.textContent = 'カメラで見る';
        this.$('.ar-hint').textContent = 'ドラッグでくるっと / タップでカバーを開け閉め';
    }

    close() {
        if (this.mode !== 'view') this.stopCamera();
        this.renderer.setAnimationLoop(null);
        this.renderer.dispose();
        window.removeEventListener('keydown', this.onKey);
        window.removeEventListener('resize', this.onResize);
        this.el.remove();
        document.body.style.overflow = '';
        current = null;
        document.getElementById('ar-gate-btn')?.focus();
    }
}
