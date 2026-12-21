import * as T from '../../vendor/nail-3d.js';

// The texture UVs occupy a shared atlas. Project each nail into its own
// coordinate system using the cuticle, tip and side landmarks of JulesHands.
function nailCoordinates(geometry) {
  const p = geometry.attributes.position;
  const point = (i) => new T.Vector3().fromBufferAttribute(p, i);
  const axis = point(22).sub(point(6)).normalize();
  const across = point(19).sub(point(11));
  across.addScaledVector(axis, -axis.dot(across)).normalize();
  const coords = Array.from({ length: p.count }, (_, i) => point(i));
  function project(direction) {
    const values = coords.map((q) => q.dot(direction));
    const min = Math.min(...values),
      range = Math.max(...values) - min;
    return values.map((v) => (v - min) / range);
  }
  const u = project(across),
    v = project(axis);
  geometry.setAttribute(
    'nailCoord',
    new T.Float32BufferAttribute(
      u.flatMap((x, i) => [x, v[i]]),
      2,
    ),
  );
}

function roseGel() {
  const gel = new T.MeshPhysicalMaterial({
    color: 0xb94265,
    roughness: 0.23,
    metalness: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    side: T.DoubleSide,
  });
  gel.userData.sheen = { value: 1 };
  gel.onBeforeCompile = (shader) => {
    shader.uniforms.sheen = gel.userData.sheen;
    shader.vertexShader =
      'attribute vec2 nailCoord; varying vec2 polishUV;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npolishUV=nailCoord;');
    shader.fragmentShader =
      'uniform float sheen; varying vec2 polishUV;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
vec3 reflection=reflect(-normalize(vViewPosition),normal);
float stripe=polishUV.x+.46*polishUV.y-.74+.33*reflection.x+.12*reflection.y;
float glow=exp(-22.*stripe*stripe);
float gleam=polishUV.y+.32*polishUV.x-mix(-.3,1.65,sheen);
totalEmissiveRadiance+=vec3(1.,.82,.60)*exp(-90.*gleam*gleam)*(.56+.35*reflection.z);
float seed=fract(sin(dot(floor(polishUV*vec2(85.,170.)),vec2(12.9898,78.233)))*43758.5453);
float sparkle=pow(seed,16.)*pow(.5+.5*sin(seed*250.+reflection.x*18.),6.);
totalEmissiveRadiance+=vec3(1.,.43,.33)*(.42*glow+sparkle*.8);
`,
      );
  };
  return gel;
}

export async function loadHand() {
  const { scene } = await new T.GLTFLoader().loadAsync('assets/models/JulesHands.glb');
  const gel = roseGel(),
    nails = [],
    names = new Set();
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      materials = [].concat(mesh.material);
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.index.count, materialIndex: 0 }];
    const indices = [];
    // Rebuild draw ranges after filtering.
    const ranges = [];
    for (const { start, count, materialIndex } of groups) {
      const material = materials[materialIndex],
        offset = indices.length;
      if (material.name === 'Skin') {
        // Both hands share one skin primitive. Keep the positive-X triangles,
        // leaving vertex order, UVs, bone indices and weights untouched.
        material.roughness = 0.76;
        material.color.setRGB(0.91, 0.86, 0.66);
        for (let i = start; i < start + count; i += 3) {
          const a = g.index.getX(i);
          if (g.attributes.position.getX(a) > 0) indices.push(a, g.index.getX(i + 1), g.index.getX(i + 2));
        }
      } else if (/^Nail_(Right|Left)_(Thumb|Index|Middle|Ring|Pinky)$/.test(material.name)) {
        names.add(material.name);
        if (material.name.startsWith('Nail_Right_')) {
          indices.push(...g.index.array.slice(start, start + count));
          nailCoordinates(g);
          materials[materialIndex] = gel;
          nails.push(mesh);
        }
      }
      if (indices.length > offset) ranges.push([offset, indices.length - offset, materialIndex]);
    }
    if (!indices.length) {
      mesh.visible = false;
      return;
    }
    g.clearGroups();
    g.setIndex(indices);
    for (const range of ranges) g.addGroup(...range);
    mesh.material = Array.isArray(mesh.material) ? materials : materials[0];
    mesh.frustumCulled = false;
  });
  if (names.size !== 10 || nails.length !== 5) throw Error('Unexpected hand model');
  scene.updateMatrixWorld(true);
  const bounds = new T.Box3();
  for (const nail of nails) bounds.expandByObject(nail, true);
  const center = bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3());
  center.z += size.z * 0.355;
  scene.position.copy(center).negate();
  const frame = new T.Group();
  frame.add(scene);
  // The positive-X hand uses the duplicate rig (.R.001). Its joint axes
  // differ per finger, so express curl and spread in the hand's bind space.
  const settings = {
    thumb: [-0.095, 0.05, 0.135, 0.08, 0],
    index: [-0.183, 0.11, 0.29, 0.1, 0.27],
    middle: [-0.018, 0.16, 0.345, 0.11, 0.18],
    ring: [0.205, 0.22, 0.385, 0.125, 0.09],
    pinky: [0.57, 0.28, 0.445, 0.15, 0],
  };
  const joints = [];
  scene.traverse((bone) => {
    if (!bone.isBone) return;
    const match = /^(?:f_)?(thumb|index|middle|ring|pinky)0([123])R001$/.exec(bone.name.replaceAll('.', ''));
    if (!match) return;
    const finger = match[1],
      segment = Number(match[2]);
    const config = settings[finger];
    const inverse = bone.matrixWorld.clone().invert();
    const axis = new T.Vector3(1, 0, 0).transformDirection(inverse);
    const spread = new T.Vector3(0, 1, 0).transformDirection(inverse);
    const sign = bone.matrixWorld.determinant() < 0 ? -1 : 1;
    if (segment === 1) {
      bone.rotateOnAxis(spread, sign * config[0]);
      const width = finger === 'thumb' ? 1.09 : 1.18;
      bone.scale.multiply(new T.Vector3(width, 0.95, width));
    }
    bone.rotateOnAxis(axis, -sign * config[segment]);
    joints.push({
      bone,
      rest: bone.quaternion.clone(),
      axis,
      delay: config[4],
      amplitude: -sign * (finger === 'thumb' ? 0.045 : [0, 0.07, 0.13, 0.04][segment]),
    });
  });
  function pose(progress) {
    gel.userData.sheen.value = progress;
    for (const { bone, rest, axis, delay, amplitude } of joints) {
      const phase = Math.max(0, Math.min(1, (progress - delay) / 0.68));
      bone.quaternion.copy(rest);
      bone.rotateOnAxis(axis, amplitude * Math.sin(Math.PI * phase) ** 2);
    }
  }
  return { frame, pose, span: Math.max(size.x, size.z) * 0.92 };
}
