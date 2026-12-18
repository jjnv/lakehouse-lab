import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  NormalBlending,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from "three";
import type { SceneController, SceneFactory, ScenePalette } from "../runtime";
import layerFragment from "../shaders/layer.frag.glsl";
import layerVertex from "../shaders/layer.vert.glsl";
import streamFragment from "../shaders/stream.frag.glsl";
import streamVertex from "../shaders/stream.vert.glsl";

/** Capas de abajo arriba; los ids coinciden con `data-tone` de la lista de la portada. */
const LAYERS = [
  { id: "storage", tone: "accent" },
  { id: "bronze", tone: "bronze" },
  { id: "silver", tone: "silver" },
  { id: "gold", tone: "gold" },
  { id: "governance", tone: "info" },
] as const satisfies ReadonlyArray<{ id: string; tone: keyof ScenePalette }>;

const SPACING = 0.62;
const PARTICLES = 900;

export const createLakehouseScene: SceneFactory = (canvas, { palette: initialPalette }) => {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(5.4, 3.4, 6.4);
  camera.lookAt(0, 0.15, 0);

  const stack = new Group();
  scene.add(stack);
  const slab = new BoxGeometry(3.4, 0.14, 2.4);
  const edges = new EdgesGeometry(slab);

  const layers = LAYERS.map((layer, index) => {
    const material = new ShaderMaterial({
      vertexShader: layerVertex,
      fragmentShader: layerFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new Color() },
        uTime: { value: 0 },
        uOpacity: { value: 0.32 },
        uIntensity: { value: 0 },
        uGrid: { value: 10 },
      },
    });
    const mesh = new Mesh(slab, material);
    const outline = new LineSegments(edges, new LineBasicMaterial({ transparent: true, opacity: 0.85 }));
    const baseY = (index - (LAYERS.length - 1) / 2) * SPACING;
    mesh.position.y = baseY;
    outline.position.y = baseY;
    mesh.renderOrder = index;
    stack.add(mesh, outline);
    return { ...layer, mesh, outline, material, baseY, target: 0 };
  });

  const streamGeometry = new BufferGeometry();
  const seeds = new Float32Array(PARTICLES);
  const speeds = new Float32Array(PARTICLES);
  for (let index = 0; index < PARTICLES; index += 1) {
    seeds[index] = (index * 0.618034) % 1;
    speeds[index] = 0.05 + ((index * 0.37) % 1) * 0.07;
  }
  streamGeometry.setAttribute("position", new BufferAttribute(new Float32Array(PARTICLES * 3), 3));
  streamGeometry.setAttribute("aSeed", new BufferAttribute(seeds, 1));
  streamGeometry.setAttribute("aSpeed", new BufferAttribute(speeds, 1));
  const streamMaterial = new ShaderMaterial({
    vertexShader: streamVertex,
    fragmentShader: streamFragment,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uHeight: { value: SPACING * LAYERS.length + 0.6 },
      uRadius: { value: 1.25 },
      uSize: { value: 70 },
      uPixelRatio: { value: renderer.getPixelRatio() },
      uAlpha: { value: 1 },
      uBronze: { value: new Color() },
      uSilver: { value: new Color() },
      uGold: { value: new Color() },
    },
  });
  const stream = new Points(streamGeometry, streamMaterial);
  stream.frustumCulled = false;
  stack.add(stream);

  function setPalette(palette: ScenePalette) {
    const dark = palette.theme === "dark";
    for (const layer of layers) {
      const color = new Color(palette[layer.tone]);
      layer.material.uniforms.uColor.value.copy(color);
      layer.material.uniforms.uOpacity.value = dark ? 0.3 : 0.5;
      layer.material.blending = dark ? AdditiveBlending : NormalBlending;
      (layer.outline.material as LineBasicMaterial).color.copy(color);
    }
    streamMaterial.uniforms.uBronze.value.set(palette.bronze);
    streamMaterial.uniforms.uSilver.value.set(palette.silver);
    streamMaterial.uniforms.uGold.value.set(palette.gold);
    streamMaterial.uniforms.uAlpha.value = dark ? 0.95 : 0.85;
    streamMaterial.blending = dark ? AdditiveBlending : NormalBlending;
    for (const material of [streamMaterial, ...layers.map((layer) => layer.material)]) material.needsUpdate = true;
  }
  setPalette(initialPalette);

  let elapsed = 0;
  let last = 0;
  let frame = 0;

  function draw(time: number) {
    stack.rotation.y = -0.55 + Math.sin(time * 0.12) * 0.35;
    for (const [index, layer] of layers.entries()) {
      const uniforms = layer.material.uniforms;
      uniforms.uTime.value = time;
      uniforms.uIntensity.value += (layer.target - uniforms.uIntensity.value) * 0.12;
      const lift = Math.sin(time * 0.8 + index * 0.9) * 0.035 + uniforms.uIntensity.value * 0.12;
      layer.mesh.position.y = layer.baseY + lift;
      layer.outline.position.y = layer.baseY + lift;
    }
    streamMaterial.uniforms.uTime.value = time;
    renderer.render(scene, camera);
  }

  function loop(now: number) {
    if (last) elapsed += Math.min((now - last) / 1000, 0.1);
    last = now;
    draw(elapsed);
    frame = requestAnimationFrame(loop);
  }

  const controller: SceneController = {
    start() {
      if (frame) return;
      last = 0;
      frame = requestAnimationFrame(loop);
    },
    stop() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    },
    renderOnce() {
      for (const layer of layers) layer.material.uniforms.uIntensity.value = layer.target;
      draw(elapsed);
    },
    resize(width, height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.fov = camera.aspect < 1.1 ? 44 : 34;
      camera.updateProjectionMatrix();
      if (!frame) draw(elapsed);
    },
    setPalette(palette) {
      setPalette(palette);
      if (!frame) draw(elapsed);
    },
    highlight(id) {
      for (const layer of layers) layer.target = layer.id === id ? 1 : 0;
      if (!frame) controller.renderOnce();
    },
    dispose() {
      controller.stop();
      slab.dispose();
      edges.dispose();
      streamGeometry.dispose();
      streamMaterial.dispose();
      for (const layer of layers) {
        layer.material.dispose();
        (layer.outline.material as LineBasicMaterial).dispose();
      }
      renderer.dispose();
    },
  };
  return controller;
};
