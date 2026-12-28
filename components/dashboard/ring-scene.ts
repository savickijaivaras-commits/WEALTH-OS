import {
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  ShadowMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  VSMShadowMap,
  WebGLRenderer,
  type Texture,
} from "three";
import { layoutRing } from "@/lib/ring-layout";

const RADIUS = 1.68;
const TUBE = 0.3;
const GAP = 0.06;
/** Trumpiausia kapsulė – rutulys su tarpu. */
const MIN_ANGLE = (2 * TUBE + GAP) / RADIUS;
const ENTRANCE_TURN = -1.1;

export interface RingItem {
  key: string;
  value: number;
  color: string;
}

export interface RingScene {
  select(key: string | null): void;
  dispose(): void;
}

interface Options {
  items: readonly RingItem[];
  onPick: (key: string) => void;
  /** Ar parodyti pasirodymo animaciją. */
  entrance: boolean;
}

/** Fotostudijos šviesdėžės: iš jų atsiranda atspindžiai ant kapsulių. */
function createStudio(renderer: WebGLRenderer): Texture {
  const studio = new Scene();
  studio.background = new Color("#0c0c0f");
  const panels: [w: number, h: number, x: number, y: number, z: number, color: string, power: number][] = [
    [7, 3, 0, 8, -3, "#ffffff", 6.8],
    [2, 7, -8, 3, 2, "#e9ecff", 4.25],
    [1.2, 6, 8, 2, -1, "#ffd9c4", 6],
    [9, 0.7, 0, 2.2, 9, "#ffffff", 2.55],
    [6, 2, 0, -7, 3, "#ff5a22", 1],
  ];
  const meshes = panels.map(([w, h, x, y, z, color, power]) => {
    const mesh = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }),
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
    return mesh;
  });
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(studio, 0.02);
  generator.dispose();
  for (const { geometry, material } of meshes) {
    geometry.dispose();
    material.dispose();
  }
  return texture;
}

/** Žiedo atkarpa su pusrutuliais galuose. Vienintelė dalis – ištisas žiedas. */
function capsule(start: number, end: number, isWhole: boolean) {
  const inset = (GAP / 2 + TUBE) / RADIUS;
  const middle = (start + end) / 2;
  const half = isWhole ? Math.PI : Math.max(0.001, (end - start) / 2 - inset);
  const tube = new TorusGeometry(RADIUS, TUBE, 40, Math.max(8, Math.ceil(half * 60)), half * 2);
  tube.rotateZ(middle - half);
  const caps = isWhole
    ? []
    : [middle - half, middle + half].map((angle) =>
        new SphereGeometry(TUBE, 40, 28).translate(RADIUS * Math.cos(angle), RADIUS * Math.sin(angle), 0),
      );
  return [tube, ...caps].map((g) => g.rotateX(-Math.PI / 2).translate(0, TUBE, 0));
}

const easeOut = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 4;

/** Piešiama tik tada, kai kas nors juda, todėl ramybės būsenoje baterija nenaudojama. */
export function createRingScene(container: HTMLElement, { items, onPick, entrance }: Options): RingScene {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  const canvas = renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab";
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;
  container.append(canvas);

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = new Scene();
  const studio = createStudio(renderer);
  scene.environment = studio;
  const camera = new PerspectiveCamera(24, 1, 0.1, 60);

  const light = new DirectionalLight("#ffffff", 1.5);
  light.position.set(-3, 8, 2.5);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.radius = 7;
  light.shadow.blurSamples = 16;
  light.shadow.bias = -0.0006;
  Object.assign(light.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
  scene.add(light);

  const floor = new Mesh(new CircleGeometry(6, 48), new ShadowMaterial({ opacity: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.03;
  floor.receiveShadow = true;
  scene.add(floor);

  const tilt = new Group();
  const ring = new Group();
  tilt.add(ring);
  scene.add(tilt);

  const colors = new Map(items.map((i) => [i.key, i.color]));
  const arcs = layoutRing(items, MIN_ANGLE);
  const parts = arcs.map(({ key, start, end }) => {
    const color = new Color(colors.get(key));
    const material = new MeshPhysicalMaterial({
      color,
      roughness: 0.24,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      emissive: color,
      emissiveIntensity: 0.02,
    });
    const group = new Group();
    for (const geometry of capsule(start, end, arcs.length === 1)) {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.key = key;
      group.add(mesh);
    }
    ring.add(group);
    const middle = (start + end) / 2;
    const push = arcs.length === 1 ? 0 : 0.12;
    return { key, group, material, x: Math.cos(middle) * push, z: -Math.sin(middle) * push, lift: 0 };
  });

  let selected: string | null = null;
  let request = 0;
  let startedAt: number | null = entrance && !calm ? null : -Infinity;
  let spin = 0;
  let velocity = 0;
  let tiltX = 0;
  let tiltZ = 0;
  let dragX: number | null = null;
  let travelled = 0;

  const draw = () => {
    if (request === 0) request = requestAnimationFrame(frame);
  };

  function frame(now: number) {
    request = 0;
    let isMoving = false;
    const elapsed = startedAt === null ? 0 : (now - startedAt) / 1000;

    parts.forEach((part, index) => {
      const goal = part.key === selected ? 1 : 0;
      part.lift = calm || Math.abs(goal - part.lift) < 0.002 ? goal : part.lift + (goal - part.lift) * 0.16;
      const grown = easeOut((elapsed - index * 0.07) / 0.9);
      if (part.lift !== goal || (startedAt !== null && grown < 1)) isMoving = true;
      part.group.visible = grown > 0;
      part.group.scale.set(0.6 + 0.4 * grown, Math.max(0.02, grown), 0.6 + 0.4 * grown);
      part.group.position.set(part.x * part.lift, 0.17 * part.lift, part.z * part.lift);
      part.material.emissiveIntensity = 0.02 + 0.18 * part.lift;
    });

    const turned = easeOut(elapsed / 1.5);
    if (startedAt !== null && turned < 1) isMoving = true;
    if (dragX === null) {
      spin += velocity;
      velocity = Math.abs(velocity) > 0.0004 ? velocity * 0.94 : 0;
      if (velocity !== 0) isMoving = true;
    }
    tilt.rotation.x += (tiltX - tilt.rotation.x) * 0.12;
    tilt.rotation.z += (tiltZ - tilt.rotation.z) * 0.12;
    if (Math.abs(tiltX - tilt.rotation.x) + Math.abs(tiltZ - tilt.rotation.z) > 0.001) isMoving = true;
    ring.rotation.y = spin + ENTRANCE_TURN * (1 - turned);

    renderer.render(scene, camera);
    if (isMoving) draw();
  }

  const raycaster = new Raycaster();
  const keyAt = (event: PointerEvent): string | undefined => {
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((event.clientY - box.top) / box.height) * 2;
    raycaster.setFromCamera(new Vector2(x, y), camera);
    return raycaster.intersectObject(ring)[0]?.object.userData.key as string | undefined;
  };

  canvas.addEventListener("pointerdown", (event) => {
    dragX = event.clientX;
    travelled = 0;
    velocity = 0;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (dragX !== null) {
      const delta = event.clientX - dragX;
      dragX = event.clientX;
      travelled += Math.abs(delta);
      velocity = delta * 0.009;
      spin += velocity;
      draw();
    } else if (event.pointerType === "mouse") {
      canvas.style.cursor = keyAt(event) ? "pointer" : "grab";
      if (calm) return;
      const box = canvas.getBoundingClientRect();
      tiltZ = -((event.clientX - box.left) / box.width - 0.5) * 0.22;
      tiltX = ((event.clientY - box.top) / box.height - 0.5) * 0.18;
      draw();
    }
  });
  canvas.addEventListener("pointerup", (event) => {
    dragX = null;
    if (calm) velocity = 0;
    if (travelled < 6) {
      velocity = 0;
      const key = keyAt(event);
      if (key) onPick(key);
    }
    draw();
  });
  canvas.addEventListener("pointercancel", () => {
    dragX = null;
    velocity = 0;
  });
  canvas.addEventListener("pointerleave", () => {
    tiltX = 0;
    tiltZ = 0;
    draw();
  });
  canvas.addEventListener("webglcontextrestored", draw);

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.set(0, 9.8, 5.2).multiplyScalar(0.87 * Math.max(1, 1.18 / camera.aspect));
    camera.lookAt(0, 0.16, 0.08);
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(container);

  // Telefone kortelė būna žemiau ekrano: animacija pradedama tik ją pamačius.
  const visibility = new IntersectionObserver(
    (entries) => {
      if (startedAt !== null || !entries.some((e) => e.isIntersecting)) return;
      startedAt = performance.now();
      draw();
    },
    { threshold: 0.35 },
  );
  visibility.observe(container);

  return {
    select(key) {
      selected = key;
      draw();
    },
    dispose() {
      cancelAnimationFrame(request);
      request = -1;
      resize.disconnect();
      visibility.disconnect();
      for (const { group, material } of parts) {
        for (const child of group.children) (child as Mesh).geometry.dispose();
        material.dispose();
      }
      floor.geometry.dispose();
      floor.material.dispose();
      light.dispose();
      studio.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
