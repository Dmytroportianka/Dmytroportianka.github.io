import * as THREE from 'three/webgpu';
import {
  step,
  normalWorldGeometry,
  output,
  texture,
  vec3,
  vec4,
  normalize,
  positionWorld,
  bumpMap,
  cameraPosition,
  color,
  uniform,
  mix,
  uv,
  max,
} from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

function latLonToVec3(latDeg, lonDeg, radius = 1.0) {
  const phi = THREE.MathUtils.degToRad(90 - latDeg);
  const theta = THREE.MathUtils.degToRad(lonDeg + 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function shortestAngleDiff(from, to) {
  const twoPi = Math.PI * 2;
  let diff = (to - from) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  if (diff < -Math.PI) diff += twoPi;
  return diff;
}

export async function mountEarthGlobe(container, locations, callbacks = {}) {
  if (!container) return null;

  const width = Math.max(container.clientWidth, 300);
  const height = Math.max(container.clientHeight, 300);

  const renderer = new THREE.WebGPURenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);

  try {
    await renderer.init();
  } catch (err) {
    console.warn('[earth-globe] WebGPU/WebGL2 init failed:', err);
    return null;
  }

  const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 100);
  camera.position.set(0, 0.9, 4.6);
  camera.lookAt(0, 0, 0);

  const scene = new THREE.Scene();

  const sun = new THREE.DirectionalLight('#ffffff', 2.2);
  sun.position.set(2.4, 1.1, 2.6);
  scene.add(sun);

  const atmosphereDayColor = uniform(color('#4db2ff'));
  const atmosphereTwilightColor = uniform(color('#bc490b'));
  const roughnessLow = uniform(0.25);
  const roughnessHigh = uniform(0.35);

  const textureLoader = new THREE.TextureLoader();

  const dayTexture = textureLoader.load('./textures/earth_day_2048.jpg');
  dayTexture.colorSpace = THREE.SRGBColorSpace;
  dayTexture.anisotropy = 8;

  const nightTexture = textureLoader.load('./textures/earth_night_2048.jpg');
  nightTexture.colorSpace = THREE.SRGBColorSpace;
  nightTexture.anisotropy = 8;

  const bumpRoughnessCloudsTexture = textureLoader.load(
    './textures/earth_bump_roughness_clouds_2048.jpg'
  );
  bumpRoughnessCloudsTexture.anisotropy = 8;

  // Fresnel & Sun Orientation (TSL)
  const viewDirection = positionWorld.sub(cameraPosition).normalize();
  const fresnel = viewDirection.dot(normalWorldGeometry).abs().oneMinus().toVar();
  const sunOrientation = normalWorldGeometry.dot(normalize(sun.position)).toVar();
  const atmosphereColor = mix(
    atmosphereTwilightColor,
    atmosphereDayColor,
    sunOrientation.smoothstep(-0.25, 0.75)
  );

  // Globe Material
  const globeMaterial = new THREE.MeshStandardNodeMaterial();
  const cloudsStrength = texture(bumpRoughnessCloudsTexture, uv()).b.smoothstep(0.2, 1);

  globeMaterial.colorNode = mix(texture(dayTexture), vec3(1), cloudsStrength.mul(2));

  const roughness = max(
    texture(bumpRoughnessCloudsTexture).g,
    step(0.01, cloudsStrength)
  );
  globeMaterial.roughnessNode = roughness.remap(0, 1, roughnessLow, roughnessHigh);

  const night = texture(nightTexture);
  const dayStrength = sunOrientation.smoothstep(-0.25, 0.5);
  const atmosphereDayStrength = sunOrientation.smoothstep(-0.5, 1);
  const atmosphereMix = atmosphereDayStrength.mul(fresnel.pow(2)).clamp(0, 1);

  let finalOutput = mix(night.rgb, output.rgb, dayStrength);
  finalOutput = mix(finalOutput, atmosphereColor, atmosphereMix);
  globeMaterial.outputNode = vec4(finalOutput, output.a);

  const bumpElevation = max(texture(bumpRoughnessCloudsTexture).r, cloudsStrength);
  globeMaterial.normalNode = bumpMap(bumpElevation);

  const globeGroup = new THREE.Group();
  // Orient Europe / Mediterranean / Asia facing front initially
  globeGroup.rotation.y = -Math.PI * 0.65;
  scene.add(globeGroup);

  const sphereGeometry = new THREE.SphereGeometry(1, 64, 64);
  const globe = new THREE.Mesh(sphereGeometry, globeMaterial);
  globeGroup.add(globe);

  // Atmosphere Shell
  const atmosphereMaterial = new THREE.MeshBasicNodeMaterial({
    side: THREE.BackSide,
    transparent: true,
  });
  let alpha = fresnel.remap(0.73, 1, 1, 0).pow(3);
  alpha = alpha.mul(sunOrientation.smoothstep(-0.5, 1));
  atmosphereMaterial.outputNode = vec4(atmosphereColor, alpha);

  const atmosphere = new THREE.Mesh(sphereGeometry, atmosphereMaterial);
  atmosphere.scale.setScalar(1.045);
  globeGroup.add(atmosphere);

  // Concord HQ Marker (42.46°N, -71.35°W)
  const hqPos = latLonToVec3(42.46, -71.35, 1.012);
  const hqGeo = new THREE.SphereGeometry(0.02, 14, 14);
  const hqMat = new THREE.MeshBasicMaterial({ color: '#00e5ff' });
  const hqMesh = new THREE.Mesh(hqGeo, hqMat);
  hqMesh.position.copy(hqPos);
  globeGroup.add(hqMesh);

  // 3D Location Pins
  const pinMap = new Map();
  const hitTargets = [];
  const pinSphereGeo = new THREE.SphereGeometry(0.024, 16, 16);
  const pinRingGeo = new THREE.RingGeometry(0.032, 0.044, 24);
  const hitGeo = new THREE.SphereGeometry(0.065, 10, 10);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  locations.forEach((item) => {
    const pos = latLonToVec3(item.lat, item.lon, 1.012);
    const pinGroup = new THREE.Group();
    pinGroup.position.copy(pos);

    const coreMat = new THREE.MeshBasicMaterial({ color: '#ff2a4b' });
    const core = new THREE.Mesh(pinSphereGeo, coreMat);
    pinGroup.add(core);

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffd43b',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(pinRingGeo, ringMat);
    ring.position.copy(pos.clone().normalize().multiplyScalar(0.006));
    ring.lookAt(pos.clone().multiplyScalar(2));
    pinGroup.add(ring);

    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.userData.loc = item.loc;
    pinGroup.add(hit);
    hitTargets.push(hit);

    globeGroup.add(pinGroup);
    pinMap.set(item.loc, { item, pinGroup, coreMat, ringMat });
  });

  // Geodesic Flight Arcs
  const byLoc = new Map(locations.map((l) => [l.loc, l]));
  const arcPairs = [
    [{ lat: 42.46, lon: -71.35 }, byLoc.get('canada'), 1.18],
    [{ lat: 42.46, lon: -71.35 }, byLoc.get('switzerland'), 1.28],
    [byLoc.get('switzerland'), byLoc.get('kyiv'), 1.16],
    [byLoc.get('kyiv'), byLoc.get('israel'), 1.16],
    [byLoc.get('israel'), byLoc.get('sri-lanka'), 1.24],
    [byLoc.get('sri-lanka'), byLoc.get('bali'), 1.2],
  ];

  const arcMat = new THREE.LineBasicMaterial({
    color: '#ffd43b',
    transparent: true,
    opacity: 0.45,
  });

  arcPairs.forEach(([a, b, peak]) => {
    if (!a || !b) return;
    const p1 = latLonToVec3(a.lat, a.lon, 1.012);
    const p2 = latLonToVec3(b.lat, b.lon, 1.012);
    const mid = p1.clone().add(p2).multiplyScalar(0.5).normalize().multiplyScalar(peak);
    const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
    const points = curve.getPoints(36);
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    globeGroup.add(new THREE.Line(geo, arcMat));
  });

  // Mount canvas
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.rotateSpeed = 0.65;

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let isDragging = false;
  let activeLoc = null;
  let targetRotY = null;
  let isVisible = true;
  let hoveredPinLoc = null;

  controls.addEventListener('start', () => {
    isDragging = true;
    targetRotY = null;
  });
  controls.addEventListener('end', () => {
    isDragging = false;
  });

  // Raycasting for Click & Hover
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = null;

  function updatePointer(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  });

  renderer.domElement.addEventListener('pointermove', (e) => {
    updatePointer(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(hitTargets, false);
    const hitLoc = hits.length ? hits[0].object.userData.loc : null;
    if (hitLoc !== hoveredPinLoc) {
      hoveredPinLoc = hitLoc;
      renderer.domElement.style.cursor = hitLoc ? 'pointer' : 'grab';
      if (callbacks.onHover) callbacks.onHover(hitLoc);
    }
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downPos) return;
    const dx = e.clientX - downPos.x;
    const dy = e.clientY - downPos.y;
    downPos = null;
    if (Math.hypot(dx, dy) > 6) return;

    updatePointer(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(hitTargets, false);
    if (hits.length && callbacks.onSelect) {
      callbacks.onSelect(hits[0].object.userData.loc);
    }
  });

  renderer.domElement.style.cursor = 'grab';

  function updatePinVisuals() {
    pinMap.forEach((entry, loc) => {
      const focused = loc === activeLoc || loc === hoveredPinLoc;
      entry.pinGroup.scale.setScalar(focused ? 1.5 : 1.0);
      entry.coreMat.color.set(focused ? '#00e5ff' : '#ff2a4b');
      entry.ringMat.color.set(focused ? '#00e5ff' : '#ffd43b');
    });
  }

  function focusLocation(loc) {
    const entry = pinMap.get(loc);
    if (!entry) return;
    activeLoc = loc;
    updatePinVisuals();

    // Rotate globeGroup.rotation.y so the pin's longitude faces the front (+Z) camera
    const baseVec = latLonToVec3(entry.item.lat, entry.item.lon, 1.0);
    const baseAngle = Math.atan2(baseVec.x, baseVec.z);
    const camAngle = Math.atan2(camera.position.x, camera.position.z);
    const desired = camAngle - baseAngle;
    targetRotY = globeGroup.rotation.y + shortestAngleDiff(globeGroup.rotation.y, desired);

    if (callbacks.onStatus) {
      callbacks.onStatus(`LOCKED // ${entry.item.label.toUpperCase()} · ${entry.item.place.toUpperCase()}`);
    }
  }

  function clearFocus() {
    activeLoc = null;
    targetRotY = null;
    updatePinVisuals();
    if (callbacks.onStatus) {
      callbacks.onStatus('ORBITAL RADAR // DRAG TO ROTATE · CLICK PIN OR PRINT');
    }
  }

  const ro = new ResizeObserver(() => {
    const w = Math.max(container.clientWidth, 300);
    const h = Math.max(container.clientHeight, 300);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  ro.observe(container);

  const timer = new THREE.Timer();
  timer.connect(document);

  let running = true;
  function animate() {
    if (!running || !isVisible) return;
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.1);

    if (targetRotY !== null) {
      const diff = targetRotY - globeGroup.rotation.y;
      globeGroup.rotation.y += diff * Math.min(1, delta * 5.5);
      if (Math.abs(diff) < 0.002) {
        globeGroup.rotation.y = targetRotY;
      }
    } else if (!isDragging && !activeLoc && !hoveredPinLoc && !reducedMotion) {
      globeGroup.rotation.y += delta * 0.12;
    }

    controls.update();
    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(animate);

  return {
    focusLocation,
    clearFocus,
    setVisible(visible) {
      isVisible = Boolean(visible);
      if (isVisible) {
        renderer.setAnimationLoop(animate);
      } else {
        renderer.setAnimationLoop(null);
      }
    },
    destroy() {
      running = false;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
    },
  };
}
