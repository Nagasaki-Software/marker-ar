import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { markerCanvas, MARKER_ID } from './markergen.js';

const APP_VERSION = '0.1.0';
document.title = `マーカーAR v${APP_VERSION}`;
const DEFAULT_MODEL = 'models/sample-equipment.glb';
const PROC_W_MAX = 960;   // 目印を探す画像の最大幅（大きいほど遠くまで読めるが重くなる）
const LOST_FRAMES = 8;    // この回数続けて見失ったらモデルを隠す
const SMOOTH = 0.5;       // 揺れを抑える強さ（0〜1、小さいほど滑らかだが遅れる）

const $ = id => document.getElementById(id);
const video = $('video'), stage = $('stage'), statusEl = $('status');
const params = new URLSearchParams(location.search);
const TEST = params.has('test');

const settings = {
  markerMm: Number(localStorage.getItem('markerMm')) || 150,
  hfov: Number(localStorage.getItem('hfov')) || 60,
  mirror: localStorage.getItem('mirror') === '1',
  realSize: localStorage.getItem('realSize') === '1',
  unit: localStorage.getItem('unit') || 'auto',
};
const UNIT_MM = { mm: 1, cm: 10, m: 1000 };

// モデルの数値1が何mmか。glTFの決まりはメートルだが、CADから変換したものはmmのままのことが多い
function modelUnit() {
  if (settings.unit !== 'auto') return settings.unit;
  return Math.max(modelSize.x, modelSize.y, modelSize.z) > 50 ? 'mm' : 'm'; // 50mを超える値ならmmとみなす
}

// ---- 3D表示 ----
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera();
camera.matrixAutoUpdate = false;
scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(1, 2, 3);
scene.add(sun);

const anchor = new THREE.Group();      // 目印の位置・向き（単位 mm）
anchor.matrixAutoUpdate = false;
anchor.visible = false;
scene.add(anchor);
const holder = new THREE.Group();      // モデルの上方向(Y)を目印の面の法線(Z)に合わせる
holder.rotation.x = Math.PI / 2;
anchor.add(holder);
const scaler = new THREE.Group();
holder.add(scaler);
let model = null;
const modelSize = new THREE.Vector3();

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

function setModel(gltfScene, name) {
  if (model) scaler.remove(model);
  const box = new THREE.Box3().setFromObject(gltfScene);
  box.getSize(modelSize);
  const c = box.getCenter(new THREE.Vector3());
  const inner = new THREE.Group();
  gltfScene.position.set(-c.x, -box.min.y, -c.z); // 目印の中心に、底面を目印の面に合わせて置く
  inner.add(gltfScene);
  model = inner;
  scaler.add(model);
  modelName = name;
  applyScale();
}
let modelName = '';

function applyScale() {
  if (!model) return;
  const s = settings.realSize
    ? UNIT_MM[modelUnit()]
    : (settings.markerMm * 2) / Math.max(modelSize.x, modelSize.z, 1e-6); // 目印の2倍の大きさに収める
  scaler.scale.setScalar(s);
  $('scaleBtn').textContent = settings.realSize ? '原寸大表示' : '縮小表示';
}

function loadModel(url, name) {
  setStatus(`モデルを読み込み中：${name}`);
  loader.load(url, g => setModel(g.scene, name), undefined,
    e => setStatus(`モデルを読み込めませんでした：${name}（${e.message || e}）`));
}

// ---- 目印の検出 ----
let cv, detector, pw = 0, ph = 0, rgba, gray, camMat, dist, objPts;
const proc = document.createElement('canvas');
const pctx = proc.getContext('2d', { willReadFrequently: true });

function setupDetector() {
  const dict = cv.getPredefinedDictionary(cv.DICT_4X4_50);
  const p = new cv.aruco_DetectorParameters();
  p.cornerRefinementMethod = cv.CORNER_REFINE_SUBPIX; // 角の位置を細かく求めて揺れを減らす
  detector = new cv.aruco_ArucoDetector(dict, p, new cv.aruco_RefineParameters(10, 3, true));
  dist = cv.Mat.zeros(4, 1, cv.CV_64F);
}

function setupSize() {
  const vw = video.videoWidth, vh = video.videoHeight;
  pw = Math.min(vw, PROC_W_MAX);
  ph = Math.round(vh * pw / vw);
  proc.width = pw; proc.height = ph;
  if (rgba) { rgba.delete(); gray.delete(); }
  rgba = new cv.Mat(ph, pw, cv.CV_8UC4);
  gray = new cv.Mat();
  renderer.setSize(pw, ph, false);
  updateCamera();
  updateObjPts();
  layout();
}

// 画角からカメラの焦点距離を見積もり、3D表示の見え方もそれに合わせる
function updateCamera() {
  if (!pw) return;
  const f = (pw / 2) / Math.tan(settings.hfov * Math.PI / 360);
  if (camMat) camMat.delete();
  camMat = cv.matFromArray(3, 3, cv.CV_64F, [f, 0, pw / 2, 0, f, ph / 2, 0, 0, 1]);
  const n = 10, fa = 200000; // 1cm〜200mまで表示
  camera.projectionMatrix.set(
    2 * f / pw, 0, 0, 0,
    0, 2 * f / ph, 0, 0,
    0, 0, -(fa + n) / (fa - n), -2 * fa * n / (fa - n),
    0, 0, -1, 0);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function updateObjPts() {
  const h = settings.markerMm / 2;
  if (objPts) objPts.delete();
  objPts = cv.matFromArray(4, 3, cv.CV_64F, [-h, h, 0, h, h, 0, h, -h, 0, -h, -h, 0]);
}

const target = new THREE.Matrix4(), tp = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
const cp = new THREE.Vector3(), cq = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
let lost = LOST_FRAMES, lastDistCm = 0;

function detect() {
  pctx.drawImage(video, 0, 0, pw, ph);
  rgba.data.set(pctx.getImageData(0, 0, pw, ph).data);
  cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
  const corners = new cv.MatVector(), rejected = new cv.MatVector(), ids = new cv.Mat();
  let found = false;
  try {
    detector.detectMarkers(gray, corners, ids, rejected);
    for (let i = 0; i < ids.rows; i++) {
      if (ids.data32S[i] !== MARKER_ID) continue;
      const c = corners.get(i);
      const img = cv.matFromArray(4, 2, cv.CV_64F, Array.from(c.data32F));
      const rvec = new cv.Mat(), tvec = new cv.Mat(), R = new cv.Mat();
      if (cv.solvePnP(objPts, img, camMat, dist, rvec, tvec, false, cv.SOLVEPNP_IPPE_SQUARE)) {
        cv.Rodrigues(rvec, R);
        const r = R.data64F, t = tvec.data64F;
        // OpenCVの座標（Y下・Z奥）→ three.jsの座標（Y上・Z手前）
        target.set(
          r[0], r[1], r[2], t[0],
          -r[3], -r[4], -r[5], -t[1],
          -r[6], -r[7], -r[8], -t[2],
          0, 0, 0, 1);
        lastDistCm = Math.hypot(t[0], t[1], t[2]) / 10;
        found = true;
      }
      c.delete(); img.delete(); rvec.delete(); tvec.delete(); R.delete();
      break;
    }
  } finally {
    corners.delete(); rejected.delete(); ids.delete();
  }
  return found;
}

function tick() {
  requestAnimationFrame(tick);
  if (!pw || video.readyState < 2) return;
  if (detect()) {
    target.decompose(tp, tq, ts);
    if (lost >= LOST_FRAMES) { cp.copy(tp); cq.copy(tq); }
    else { cp.lerp(tp, 1 - SMOOTH * 0.8); cq.slerp(tq, 1 - SMOOTH * 0.8); }
    anchor.matrix.compose(cp, cq, one);
    lost = 0;
  } else {
    lost++;
  }
  anchor.visible = !!model && lost < LOST_FRAMES;
  renderer.render(scene, camera);
  showStatus();
}

let lastStatus = '';
function showStatus() {
  let s;
  if (!model) s = 'モデルを読み込み中…';
  else if (lost < LOST_FRAMES) s = `目印を検出中　距離 約${lastDistCm.toFixed(0)} cm`;
  else s = '目印を探しています（目印全体がカメラに写るようにしてください）';
  if (model) {
    const u = modelUnit(), k = UNIT_MM[u] / 1000;
    const f = v => (v * k).toFixed(2);
    s += `　｜　${modelName}　原寸 ${f(modelSize.x)} × ${f(modelSize.z)} × 高さ ${f(modelSize.y)} m（単位 ${u}${settings.unit === 'auto' ? '・自動判定' : ''}）`;
  }
  setStatus(s);
}
function setStatus(s) { if (s !== lastStatus) { statusEl.textContent = s; lastStatus = s; } }

// ---- 画面の大きさ合わせ ----
function layout() {
  if (!pw) return;
  const wrap = $('wrap').getBoundingClientRect();
  const k = Math.min(wrap.width / pw, wrap.height / ph);
  stage.style.width = `${Math.floor(pw * k)}px`;
  stage.style.height = `${Math.floor(ph * k)}px`;
}
addEventListener('resize', layout);

// ---- カメラ ----
let stream = null;
async function startCamera(deviceId) {
  if (stream) stream.getTracks().forEach(t => t.stop());
  const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
  const v = deviceId ? { deviceId: { exact: deviceId }, ...size } : { facingMode: { ideal: 'environment' }, ...size };
  stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false });
  video.srcObject = stream;
  await video.play();
  await fillCameraList(stream.getVideoTracks()[0].getSettings().deviceId);
  setupSize();
}

async function fillCameraList(current) {
  const sel = $('camSel');
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  sel.innerHTML = '';
  cams.forEach((d, i) => {
    const o = document.createElement('option');
    o.value = d.deviceId;
    o.textContent = d.label || `カメラ ${i + 1}`;
    if (d.deviceId === current) o.selected = true;
    sel.appendChild(o);
  });
}

// 動作確認用：カメラの代わりに、動く目印の映像を作る（index.html?test で開く）
function startTestSource() {
  const c = document.createElement('canvas');
  c.width = 1280; c.height = 720;
  const ctx = c.getContext('2d');
  const mk = markerCanvas(cv, 240);
  const t0 = performance.now();
  (function draw() {
    const t = (performance.now() - t0) / 1000;
    ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, 1280, 720);
    ctx.save();
    ctx.translate(640 + Math.sin(t * 0.7) * 200, 380);
    ctx.rotate(t * 0.5);
    ctx.fillStyle = '#fff'; ctx.fillRect(-150, -150, 300, 300);
    ctx.drawImage(mk, -120, -120);
    ctx.restore();
    requestAnimationFrame(draw);
  })();
  video.srcObject = c.captureStream(30);
  return video.play().then(() => {
    $('camSel').innerHTML = '<option>テスト映像</option>';
    setupSize();
  });
}

// ---- 操作パネル ----
function bindUI() {
  $('markerMm').value = settings.markerMm;
  $('hfov').value = settings.hfov;
  $('mirror').checked = settings.mirror;
  $('unit').value = settings.unit;
  $('unit').addEventListener('change', e => {
    settings.unit = e.target.value; localStorage.setItem('unit', settings.unit);
    applyScale();
  });
  stage.classList.toggle('mirror', settings.mirror);

  $('markerMm').addEventListener('change', e => {
    const v = Number(e.target.value);
    if (!(v >= 10)) { e.target.value = settings.markerMm; return; }
    settings.markerMm = v; localStorage.setItem('markerMm', v);
    updateObjPts(); applyScale();
  });
  $('hfov').addEventListener('change', e => {
    const v = Number(e.target.value);
    if (!(v >= 30 && v <= 120)) { e.target.value = settings.hfov; return; }
    settings.hfov = v; localStorage.setItem('hfov', v);
    updateCamera();
  });
  $('mirror').addEventListener('change', e => {
    settings.mirror = e.target.checked; localStorage.setItem('mirror', settings.mirror ? '1' : '0');
    stage.classList.toggle('mirror', settings.mirror);
  });
  $('scaleBtn').addEventListener('click', () => {
    settings.realSize = !settings.realSize; localStorage.setItem('realSize', settings.realSize ? '1' : '0');
    applyScale();
  });
  $('camSel').addEventListener('change', e => {
    if (!TEST) startCamera(e.target.value).catch(showCameraError);
  });
  $('file').addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    loadModel(url, f.name);
  });
}

function showCameraError(e) {
  const why = e && e.name === 'NotAllowedError' ? 'カメラの使用が許可されていません。アドレス欄の左のアイコンから「カメラ」を許可してください。'
    : e && e.name === 'NotFoundError' ? 'カメラが見つかりません。Webカメラの接続を確認してください。'
    : `カメラを開けませんでした（${e && (e.name || e.message) || e}）。他のアプリがカメラを使っていないか確認してください。`;
  setStatus(why);
}

// ---- 起動 ----
(async () => {
  bindUI();
  applyScale();
  setStatus('部品を読み込み中…（初回は数秒かかります）');
  await window.cvReady;
  cv = window.cv;
  setupDetector();
  loadModel(DEFAULT_MODEL, DEFAULT_MODEL.split('/').pop());
  try {
    if (TEST) await startTestSource();
    else await startCamera();
  } catch (e) {
    showCameraError(e);
    return;
  }
  tick();
})();
