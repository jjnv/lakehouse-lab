/**
 * Carta batimétrica de la portada en WebGL2 puro (sin three.js): un triángulo a pantalla
 * completa y todo el dibujo en el fragment shader. Comparte el campo con bathymetry.ts.
 */
import {
  CHART_ANCHOR,
  CHART_BANDS,
  CHART_BASINS,
  CHART_COAST,
  CHART_DEPTH_SCALE,
  CHART_HEIGHT,
  CHART_MAJOR_EVERY,
  CHART_RIPPLE,
  CHART_SHORE,
  CHART_WIDTH,
  CHART_ZONE_STEP,
  CHART_ZONES,
  soundingRoute,
} from "../bathymetry";
import type { SceneFactory, ScenePalette } from "../runtime";
import chartFragment from "../shaders/chart.frag.glsl";
import chartVertex from "../shaders/chart.vert.glsl";

const PING_SECONDS = 9;
const TIDE_SPEED = 0.12;
/** Pulsos del cursor: vida, separación mínima entre dos y radio (al pasar y al pulsar). */
const POINTER_PING_SECONDS = 2.4;
const POINTER_PING_GAP = 0.42;
const POINTER_PING_RADIUS = { move: 140, press: 380 } as const;
const COLOR_UNIFORMS = ["paper", "shallow", "deep", "contour", "ink", "bronze", "silver", "gold"] as const;

type Ping = { x: number; y: number; born: number; life: number; radius: number };

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("No se pudo crear el shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "";
    gl.deleteShader(shader);
    throw new Error(`Shader de la carta: ${log}`);
  }
  return shader;
}

/** Convierte un color CSS calculado (hex o rgb()) en componentes 0..1. */
export function cssColorToRgb(value: string): [number, number, number] {
  const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3 ? hex[1].split("").map((digit) => digit + digit).join("") : hex[1];
    return [0, 2, 4].map((start) => parseInt(digits.slice(start, start + 2), 16) / 255) as [number, number, number];
  }
  const rgb = value.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
  return [0.5, 0.5, 0.5];
}

export const createChartScene: SceneFactory = (canvas, options) => {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false });
  if (!gl) throw new Error("WebGL2 no disponible");

  const program = gl.createProgram();
  if (!program) throw new Error("No se pudo crear el programa");
  const vertex = compile(gl, gl.VERTEX_SHADER, chartVertex);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, chartFragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Programa de la carta: ${gl.getProgramInfoLog(program) ?? ""}`);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform4f(uniform("u_view"), CHART_WIDTH, CHART_HEIGHT, CHART_ANCHOR.x, CHART_ANCHOR.y);
  gl.uniform4fv(uniform("u_basins"), CHART_BASINS.flatMap(([cx, cy, rx, ry]) => [cx, cy, rx, ry]));
  gl.uniform4fv(uniform("u_weights"), CHART_BASINS.map((basin) => basin[4]));
  gl.uniform3f(uniform("u_ripple1"), CHART_RIPPLE.a1, CHART_RIPPLE.fx1, CHART_RIPPLE.fy1);
  gl.uniform3f(uniform("u_ripple2"), CHART_RIPPLE.a2, CHART_RIPPLE.fx2, CHART_RIPPLE.fy2);
  gl.uniform2f(uniform("u_coast"), CHART_COAST.from, CHART_COAST.width);
  gl.uniform1f(uniform("u_scale"), CHART_DEPTH_SCALE);
  gl.uniform1f(uniform("u_bands"), CHART_BANDS);
  gl.uniform1f(uniform("u_shore"), CHART_SHORE);
  gl.uniform4fv(uniform("u_zoneBands"), CHART_ZONES.map((zone) => zone.band));
  gl.uniform4fv(uniform("u_zoneTints"), CHART_ZONES.map((zone) => zone.tint));
  gl.uniform1f(uniform("u_zoneStep"), CHART_ZONE_STEP);
  gl.uniform1f(uniform("u_majorEvery"), CHART_MAJOR_EVERY);
  const [origin] = soundingRoute(1);

  const resolution = uniform("u_resolution");
  const tide = uniform("u_tide");
  const pingsUniform = uniform("u_pings");
  const pings: Ping[] = [];
  const pingData = new Float32Array(16);
  const dpr = uniform("u_dpr");

  const applyPalette = (palette: ScenePalette) => {
    for (const name of COLOR_UNIFORMS) gl.uniform3fv(uniform(`u_${name}`), cssColorToRgb(palette[name]));
  };
  applyPalette(options.palette);

  // El reloj solo avanza mientras la animación corre: al pausar se conserva el fotograma.
  let elapsed = 0;
  let last = 0;
  let frame = 0;
  let animating = false;

  const draw = () => {
    gl.uniform1f(tide, elapsed * TIDE_SPEED);
    pingData.fill(-1);
    if (animating) {
      pingData.set([origin.x, origin.y, (elapsed % PING_SECONDS) / PING_SECONDS, 300], 0);
      for (let index = pings.length - 1; index >= 0; index -= 1) {
        if (elapsed - pings[index].born > pings[index].life) pings.splice(index, 1);
      }
      pings.slice(-3).forEach((pulse, slot) => {
        pingData.set([pulse.x, pulse.y, (elapsed - pulse.born) / pulse.life, pulse.radius], (slot + 1) * 4);
      });
    }
    gl.uniform4fv(pingsUniform, pingData);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // Sonar del cursor: la superficie es el contenedor marcado con data-sonar-surface (la portada
  // entera, para que también responda bajo el texto) o, si no hay, el propio lienzo.
  const toChart = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(box.width / CHART_WIDTH, box.height / CHART_HEIGHT);
    const offsetX = (box.width - CHART_WIDTH * scale) * CHART_ANCHOR.x;
    const offsetY = (box.height - CHART_HEIGHT * scale) * CHART_ANCHOR.y;
    return { x: (event.clientX - box.left - offsetX) / scale, y: (event.clientY - box.top - offsetY) / scale };
  };
  let lastPointerPing = -Infinity;
  const surface: HTMLElement = canvas.closest<HTMLElement>("[data-sonar-surface]") ?? canvas;
  const onMove = (event: PointerEvent) => {
    if (!animating || event.pointerType === "touch" || elapsed - lastPointerPing < POINTER_PING_GAP) return;
    lastPointerPing = elapsed;
    pings.push({ ...toChart(event), born: elapsed, life: POINTER_PING_SECONDS, radius: POINTER_PING_RADIUS.move });
  };
  const onDown = (event: PointerEvent) => {
    if (!animating) return;
    lastPointerPing = elapsed;
    pings.push({ ...toChart(event), born: elapsed, life: POINTER_PING_SECONDS * 1.4, radius: POINTER_PING_RADIUS.press });
  };
  surface.addEventListener("pointermove", onMove);
  surface.addEventListener("pointerdown", onDown);

  const loop = (now: number) => {
    elapsed += Math.min(0.1, (now - last) / 1000);
    last = now;
    draw();
    frame = requestAnimationFrame(loop);
  };

  return {
    start() {
      if (animating) return;
      animating = true;
      last = performance.now();
      frame = requestAnimationFrame(loop);
    },
    stop() {
      animating = false;
      cancelAnimationFrame(frame);
    },
    renderOnce() {
      draw();
    },
    resize(width, height) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(resolution, canvas.width, canvas.height);
      gl.uniform1f(dpr, ratio);
      draw();
    },
    setPalette(palette) {
      applyPalette(palette);
      draw();
    },
    dispose() {
      surface.removeEventListener("pointermove", onMove);
      surface.removeEventListener("pointerdown", onDown);
      cancelAnimationFrame(frame);
      animating = false;
      gl.deleteBuffer(buffer);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      gl.deleteProgram(program);
    },
  };
};
