import * as T from '../../vendor/nail-3d.js';
import { loadHand } from './hand-model.js?v=tap';

export async function createViewer(canvas) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return null;
  const { frame, span, pose } = await loadHand();
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.84;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 6);
  camera.position.z = 2;
  const room = new T.RoomEnvironment(),
    pm = new T.PMREMGenerator(renderer),
    env = pm.fromScene(room, 0.04);
  room.dispose();
  pm.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.55;
  scene.add(frame, new T.HemisphereLight(0xfffafa, 0xfbe3ef, 0.48));
  function light(x, y, z, p) {
    const l = new T.DirectionalLight(0xfff9f8, p);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  }
  const key = light(-2, 3, 4, 1.35);
  light(2, 1, 1, 0.42);
  light(1, 2, -2, 1);
  // Reduce GPU work on small or memory-constrained devices.
  const constrained = navigator.deviceMemory <= 4 || navigator.connection?.saveData;
  let width, height;
  function draw(w, h, yaw = 0, pitch = 0, float = 0, shine = 0, roll = 0, progress = 1, wave = 1) {
    if (!w || !h) return;
    if (width !== w || height !== h) {
      width = w;
      height = h;
      renderer.setPixelRatio(
        Math.min(devicePixelRatio, constrained ? 1.15 : w < 550 ? 1.5 : 1.8, Math.sqrt(1000000 / (w * h))),
      );
      renderer.setSize(w, h, false);
      camera.right = (span * Math.max(1.11, (1.21 * w) / h)) / 2;
      camera.left = -camera.right;
      camera.top = (camera.right * h) / w;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
    }
    pose(progress, wave);
    frame.rotation.set(Math.PI / 2 + pitch, yaw, -0.32 + roll, 'ZYX');
    frame.position.y = (float * camera.top * 2) / h;
    key.position.x = -2 + shine;
    renderer.render(scene, camera);
  }
  function dispose() {
    const resources = new Set();
    frame.traverse((m) => {
      if (!m.isMesh) return;
      resources.add(m.geometry);
      for (const mat of [].concat(m.material)) {
        resources.add(mat);
        if (mat.map) resources.add(mat.map);
      }
    });
    resources.forEach((item) => item.dispose());
    env.dispose();
    renderer.dispose();
  }
  return { draw, dispose };
}
