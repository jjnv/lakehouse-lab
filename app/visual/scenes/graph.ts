import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  NormalBlending,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Locale } from "../../i18n/config";
import type { GraphTone, SceneGraph } from "../graphs";
import type { SceneController, SceneFactory, ScenePalette } from "../runtime";
import glowFragment from "../shaders/glow.frag.glsl";
import glowVertex from "../shaders/glow.vert.glsl";
import layerFragment from "../shaders/layer.frag.glsl";
import layerVertex from "../shaders/layer.vert.glsl";

const PACKETS_PER_EDGE = 3;

function toneColor(palette: ScenePalette, tone: GraphTone): string {
  return tone === "muted" ? palette.muted : palette[tone];
}

/** Grafo animado: nodos de vidrio, aristas y paquetes que viajan; `hot` marca una incidencia. */
export function createGraphScene(graph: SceneGraph, { locale, hot = null }: { locale: Locale; hot?: string | null }): SceneFactory {
  return (canvas, { palette: initialPalette, labels }) => {
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new Scene();
    const camera = new PerspectiveCamera(38, 1, 0.1, 100);
    const world = new Group();
    scene.add(world);

    const bounds = graph.nodes.reduce((box, node) => ({
      minX: Math.min(box.minX, node.x), maxX: Math.max(box.maxX, node.x),
      minY: Math.min(box.minY, node.y), maxY: Math.max(box.maxY, node.y),
    }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
    const center = new Vector3((bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2, 0);
    // Medio ancho/alto a encuadrar, con margen para esferas y etiquetas.
    const halfX = (bounds.maxX - bounds.minX) / 2 + 1.1;
    const halfY = (bounds.maxY - bounds.minY) / 2 + 1.1;

    const sphere = new IcosahedronGeometry(1, 3);
    const positions = new Map<string, Vector3>();
    const nodes = graph.nodes.map((node) => {
      const position = new Vector3(node.x, node.y, node.z).sub(center);
      positions.set(node.id, position);
      const material = new ShaderMaterial({
        vertexShader: layerVertex,
        fragmentShader: layerFragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uColor: { value: new Color() },
          uTime: { value: 0 },
          uOpacity: { value: 0.4 },
          uIntensity: { value: 0 },
          uGrid: { value: 6 },
        },
      });
      const mesh = new Mesh(sphere, material);
      mesh.position.copy(position);
      mesh.scale.setScalar(node.size);
      world.add(mesh);
      let label: HTMLSpanElement | null = null;
      if (labels) {
        label = document.createElement("span");
        label.textContent = node.label[locale];
        if (node.id === hot) label.dataset.hot = "true";
        labels.append(label);
      }
      return { node, mesh, material, label, target: 0 };
    });

    const edgePositions = new Float32Array(graph.edges.length * 6);
    graph.edges.forEach(([from, to], index) => {
      const a = positions.get(from)!;
      const b = positions.get(to)!;
      edgePositions.set([a.x, a.y, a.z, b.x, b.y, b.z], index * 6);
    });
    const edgeGeometry = new BufferGeometry();
    edgeGeometry.setAttribute("position", new BufferAttribute(edgePositions, 3));
    const edgeMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.55 });
    world.add(new LineSegments(edgeGeometry, edgeMaterial));

    const packetCount = graph.edges.length * PACKETS_PER_EDGE;
    const packetGeometry = new BufferGeometry();
    const packetPositions = new Float32Array(packetCount * 3);
    const packetColors = new Float32Array(packetCount * 3);
    const packetSizes = new Float32Array(packetCount).fill(46);
    packetGeometry.setAttribute("position", new BufferAttribute(packetPositions, 3));
    packetGeometry.setAttribute("aColor", new BufferAttribute(packetColors, 3));
    packetGeometry.setAttribute("aSize", new BufferAttribute(packetSizes, 1));
    const packetMaterial = new ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: glowFragment,
      transparent: true,
      depthWrite: false,
      uniforms: { uPixelRatio: { value: renderer.getPixelRatio() }, uAlpha: { value: 1 } },
    });
    const packets = new Points(packetGeometry, packetMaterial);
    packets.frustumCulled = false;
    world.add(packets);

    function setPalette(next: ScenePalette) {
      const dark = next.theme === "dark";
      for (const item of nodes) {
        item.material.uniforms.uColor.value.set(item.node.id === hot ? next.danger : toneColor(next, item.node.tone));
        item.material.uniforms.uOpacity.value = dark ? 0.38 : 0.62;
        item.material.blending = dark ? AdditiveBlending : NormalBlending;
        item.material.needsUpdate = true;
      }
      edgeMaterial.color.set(next.border);
      edgeMaterial.opacity = dark ? 0.6 : 0.9;
      packetMaterial.blending = dark ? AdditiveBlending : NormalBlending;
      packetMaterial.needsUpdate = true;
      const color = new Color();
      graph.edges.forEach(([from, to], edgeIndex) => {
        const source = graph.nodes.find((node) => node.id === from)!;
        color.set(from === hot || to === hot ? next.danger : toneColor(next, source.tone));
        for (let packet = 0; packet < PACKETS_PER_EDGE; packet += 1) color.toArray(packetColors, (edgeIndex * PACKETS_PER_EDGE + packet) * 3);
      });
      packetGeometry.attributes.aColor.needsUpdate = true;
    }
    setPalette(initialPalette);

    const projected = new Vector3();
    let width = 1;
    let height = 1;
    function placeLabels() {
      for (const item of nodes) {
        if (!item.label) continue;
        projected.copy(item.mesh.position).applyMatrix4(world.matrixWorld).project(camera);
        item.label.style.transform = `translate(-50%, 0) translate(${((projected.x + 1) / 2) * width}px, ${((1 - projected.y) / 2) * height + item.node.size * 36}px)`;
      }
    }

    let elapsed = 0;
    let last = 0;
    let frame = 0;
    function draw(time: number) {
      world.rotation.y = Math.sin(time * 0.18) * 0.28;
      world.rotation.x = -0.08 + Math.sin(time * 0.11) * 0.05;
      for (const item of nodes) {
        const pulse = item.node.id === hot ? 0.55 + 0.45 * Math.sin(time * 3.2) : 0;
        const uniforms = item.material.uniforms;
        uniforms.uTime.value = time;
        uniforms.uIntensity.value += (Math.max(item.target, pulse) - uniforms.uIntensity.value) * 0.2;
        item.mesh.scale.setScalar(item.node.size * (1 + uniforms.uIntensity.value * 0.18));
      }
      graph.edges.forEach(([from, to], edgeIndex) => {
        const a = positions.get(from)!;
        const b = positions.get(to)!;
        const slow = from === hot || to === hot ? 0.35 : 1;
        for (let packet = 0; packet < PACKETS_PER_EDGE; packet += 1) {
          const t = (packet / PACKETS_PER_EDGE + time * 0.22 * slow + edgeIndex * 0.137) % 1;
          const offset = (edgeIndex * PACKETS_PER_EDGE + packet) * 3;
          packetPositions[offset] = a.x + (b.x - a.x) * t;
          packetPositions[offset + 1] = a.y + (b.y - a.y) * t;
          packetPositions[offset + 2] = a.z + (b.z - a.z) * t;
        }
      });
      packetGeometry.attributes.position.needsUpdate = true;
      world.updateMatrixWorld();
      renderer.render(scene, camera);
      placeLabels();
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
        draw(elapsed);
      },
      resize(nextWidth, nextHeight) {
        width = nextWidth;
        height = Math.max(nextHeight, 1);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        const tan = Math.tan((camera.fov * Math.PI) / 360);
        const fit = Math.max(halfX / (tan * camera.aspect), halfY / tan);
        camera.position.set(0, 0.4, Math.max(fit, 4.5));
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        if (!frame) draw(elapsed);
      },
      setPalette(next) {
        setPalette(next);
        if (!frame) draw(elapsed);
      },
      highlight(id) {
        for (const item of nodes) item.target = item.node.id === id ? 1 : 0;
        if (!frame) draw(elapsed);
      },
      dispose() {
        controller.stop();
        sphere.dispose();
        edgeGeometry.dispose();
        edgeMaterial.dispose();
        packetGeometry.dispose();
        packetMaterial.dispose();
        for (const item of nodes) {
          item.material.dispose();
          item.label?.remove();
        }
        renderer.dispose();
      },
    };
    return controller;
  };
}
