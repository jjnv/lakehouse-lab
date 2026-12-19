import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Locale } from "../../i18n/config";
import type { GraphTone, SceneGraph } from "../graphs";
import type { SceneController, SceneFactory, ScenePalette } from "../runtime";
import markFragment from "../shaders/mark.frag.glsl";
import markVertex from "../shaders/mark.vert.glsl";
import packetFragment from "../shaders/packet.frag.glsl";
import packetVertex from "../shaders/packet.vert.glsl";

const PACKETS_PER_EDGE = 2;
/** Radio visible de un nodo respecto a su `size` del grafo. */
const MARK_RADIUS = 0.62;
/** Tamaño de la sonda en píxeles CSS. */
const PACKET_PX = 9;
/** Separación en píxeles entre el aro del nodo y su rótulo. */
const LABEL_GAP = 7;

function toneColor(palette: ScenePalette, tone: GraphTone): string {
  return tone === "muted" ? palette.muted : palette[tone];
}

/**
 * Grafo como carta náutica plana: cada nodo es un símbolo (disco, aro y punto),
 * las aristas son derrotas discontinuas y las sondas avanzan por ellas.
 * `hot` marca una incidencia con un pulso de sonar en el color de peligro.
 */
export function createGraphScene(graph: SceneGraph, { locale, hot = null }: { locale: Locale; hot?: string | null }): SceneFactory {
  return (canvas, { palette: initialPalette, labels }) => {
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, -10, 10);
    const world = new Group();
    scene.add(world);

    const bounds = graph.nodes.reduce((box, node) => ({
      minX: Math.min(box.minX, node.x), maxX: Math.max(box.maxX, node.x),
      minY: Math.min(box.minY, node.y), maxY: Math.max(box.maxY, node.y),
    }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
    const center = new Vector3((bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2, 0);
    // Medio ancho/alto a encuadrar, con margen para los rótulos bajo cada nodo.
    const halfX = (bounds.maxX - bounds.minX) / 2 + 1.25;
    const halfY = (bounds.maxY - bounds.minY) / 2 + 0.95;

    // La carta es plana: la profundidad `z` del grafo no se proyecta.
    const positions = new Map<string, Vector3>();
    for (const node of graph.nodes) positions.set(node.id, new Vector3(node.x - center.x, node.y - center.y, 0));

    const plane = new PlaneGeometry(1, 1);
    const nodes = graph.nodes.map((node) => {
      const position = positions.get(node.id)!;
      const material = new ShaderMaterial({
        vertexShader: markVertex,
        fragmentShader: markFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uColor: { value: new Color() },
          uPaper: { value: new Color() },
          uInk: { value: new Color() },
          uIntensity: { value: 0 },
          uHot: { value: node.id === hot ? 1 : 0 },
          uTime: { value: 0 },
        },
      });
      const mesh = new Mesh(plane, material);
      mesh.position.copy(position);
      // El cuadrado cubre cuatro radios para dejar sitio al eco y al pulso.
      mesh.scale.setScalar(node.size * MARK_RADIUS * 4);
      mesh.renderOrder = 2;
      world.add(mesh);
      let label: HTMLSpanElement | null = null;
      if (labels) {
        label = document.createElement("span");
        label.textContent = node.label[locale];
        if (node.id === hot) label.dataset.hot = "true";
        labels.append(label);
      }
      return { node, position, material, label, target: 0 };
    });

    const edgePositions = new Float32Array(graph.edges.length * 6);
    graph.edges.forEach(([from, to], index) => {
      const a = positions.get(from)!;
      const b = positions.get(to)!;
      edgePositions.set([a.x, a.y, 0, b.x, b.y, 0], index * 6);
    });
    const edgeGeometry = new BufferGeometry();
    edgeGeometry.setAttribute("position", new BufferAttribute(edgePositions, 3));
    const edgeMaterial = new LineDashedMaterial({ transparent: true, depthTest: false, dashSize: 0.1, gapSize: 0.075 });
    const edges = new LineSegments(edgeGeometry, edgeMaterial);
    edges.computeLineDistances();
    edges.renderOrder = 0;
    world.add(edges);

    const packetCount = graph.edges.length * PACKETS_PER_EDGE;
    const packetGeometry = new BufferGeometry();
    const packetPositions = new Float32Array(packetCount * 3);
    const packetColors = new Float32Array(packetCount * 3);
    const packetSizes = new Float32Array(packetCount).fill(PACKET_PX);
    packetGeometry.setAttribute("position", new BufferAttribute(packetPositions, 3));
    packetGeometry.setAttribute("aColor", new BufferAttribute(packetColors, 3));
    packetGeometry.setAttribute("aSize", new BufferAttribute(packetSizes, 1));
    const packetMaterial = new ShaderMaterial({
      vertexShader: packetVertex,
      fragmentShader: packetFragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { uPixelRatio: { value: renderer.getPixelRatio() }, uAlpha: { value: 1 }, uPaper: { value: new Color() } },
    });
    const packets = new Points(packetGeometry, packetMaterial);
    packets.frustumCulled = false;
    packets.renderOrder = 1;
    world.add(packets);

    function setPalette(next: ScenePalette) {
      const dark = next.theme === "dark";
      for (const item of nodes) {
        const uniforms = item.material.uniforms;
        uniforms.uColor.value.set(item.node.id === hot ? next.danger : toneColor(next, item.node.tone));
        uniforms.uPaper.value.set(next.paper);
        uniforms.uInk.value.set(next.ink);
      }
      edgeMaterial.color.set(next.ink);
      edgeMaterial.opacity = dark ? 0.42 : 0.5;
      packetMaterial.uniforms.uPaper.value.set(next.paper);
      const color = new Color();
      graph.edges.forEach(([from, to], edgeIndex) => {
        const source = graph.nodes.find((node) => node.id === from)!;
        color.set(from === hot || to === hot ? next.danger : toneColor(next, source.tone));
        for (let packet = 0; packet < PACKETS_PER_EDGE; packet += 1) color.toArray(packetColors, (edgeIndex * PACKETS_PER_EDGE + packet) * 3);
      });
      packetGeometry.attributes.aColor.needsUpdate = true;
    }
    setPalette(initialPalette);

    let width = 1;
    let height = 1;
    let viewHalfX = halfX;
    let viewHalfY = halfY;
    function placeLabels() {
      const pxPerUnit = height / (2 * viewHalfY);
      for (const item of nodes) {
        if (!item.label) continue;
        const x = ((item.position.x + viewHalfX) / (2 * viewHalfX)) * width;
        const y = ((viewHalfY - item.position.y) / (2 * viewHalfY)) * height + item.node.size * MARK_RADIUS * pxPerUnit + LABEL_GAP;
        item.label.style.transform = `translate(-50%, 0) translate(${x}px, ${y}px)`;
      }
    }

    let elapsed = 0;
    let last = 0;
    let frame = 0;
    function draw(time: number) {
      for (const item of nodes) {
        const uniforms = item.material.uniforms;
        uniforms.uTime.value = time;
        uniforms.uIntensity.value += (item.target - uniforms.uIntensity.value) * 0.2;
      }
      graph.edges.forEach(([from, to], edgeIndex) => {
        const a = positions.get(from)!;
        const b = positions.get(to)!;
        const slow = from === hot || to === hot ? 0.35 : 1;
        for (let packet = 0; packet < PACKETS_PER_EDGE; packet += 1) {
          const t = (packet / PACKETS_PER_EDGE + time * 0.16 * slow + edgeIndex * 0.137) % 1;
          const offset = (edgeIndex * PACKETS_PER_EDGE + packet) * 3;
          packetPositions[offset] = a.x + (b.x - a.x) * t;
          packetPositions[offset + 1] = a.y + (b.y - a.y) * t;
          packetPositions[offset + 2] = 0;
        }
      });
      packetGeometry.attributes.position.needsUpdate = true;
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
        // Sin movimiento: el resalte se aplica de inmediato.
        for (const item of nodes) item.material.uniforms.uIntensity.value = item.target;
        draw(elapsed);
      },
      resize(nextWidth, nextHeight) {
        width = nextWidth;
        height = Math.max(nextHeight, 1);
        renderer.setSize(width, height, false);
        const aspect = width / height;
        viewHalfY = Math.max(halfY, halfX / aspect);
        viewHalfX = viewHalfY * aspect;
        camera.left = -viewHalfX;
        camera.right = viewHalfX;
        camera.top = viewHalfY;
        camera.bottom = -viewHalfY;
        camera.updateProjectionMatrix();
        placeLabels();
        if (!frame) draw(elapsed);
      },
      setPalette(next) {
        setPalette(next);
        if (!frame) draw(elapsed);
      },
      highlight(id) {
        for (const item of nodes) item.target = item.node.id === id ? 1 : 0;
        if (!frame) controller.renderOnce();
      },
      dispose() {
        controller.stop();
        plane.dispose();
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
