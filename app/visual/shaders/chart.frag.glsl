#version 300 es
// Carta batimétrica: bandas de profundidad, isóbatas nítidas con fwidth y un pulso de sonda.
// El campo replica depthAt() de app/visual/bathymetry.ts; las constantes llegan como uniforms.
precision highp float;

uniform vec2 u_resolution;   // lienzo en píxeles de dispositivo
uniform vec4 u_view;         // ancho y alto de la carta, anclaje x/y del encaje
uniform vec4 u_basins[4];    // centro y radio normalizados de cada cuenca
uniform vec4 u_weights;      // peso de cada cuenca
uniform vec3 u_ripple1;      // amplitud, frecuencia x, frecuencia y
uniform vec3 u_ripple2;
uniform vec2 u_coast;        // inicio y anchura de la costa (fracción del ancho)
uniform float u_scale;       // normaliza la profundidad máxima
uniform float u_bands;
uniform float u_shore;
uniform float u_tide;        // fase de la ondulación (radianes)
uniform float u_ping;        // 0..1 edad del pulso; < 0 lo oculta
uniform vec2 u_origin;       // origen del pulso, en unidades de carta
uniform float u_dpr;
uniform vec3 u_paper;
uniform vec3 u_shallow;
uniform vec3 u_deep;
uniform vec3 u_contour;
uniform vec3 u_ink;

out vec4 fragColor;

float depthAt(vec2 p) {
  vec2 n = p / u_view.xy;
  float depth = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 q = (n - u_basins[i].xy) / u_basins[i].zw;
    depth += u_weights[i] * exp(-dot(q, q));
  }
  depth += u_ripple1.x * sin(p.x * u_ripple1.y + p.y * u_ripple1.z + u_tide);
  depth += u_ripple2.x * cos(p.x * u_ripple2.y + p.y * u_ripple2.z - u_tide * 0.7);
  float s = clamp((n.x - u_coast.x) / u_coast.y, 0.0, 1.0);
  return max(0.0, depth * s * s * (3.0 - 2.0 * s) * u_scale);
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  float scale = min(u_resolution.x / u_view.x, u_resolution.y / u_view.y);
  vec2 offset = (u_resolution - u_view.xy * scale) * u_view.zw;
  vec2 p = (pixel - offset) / scale;

  float depth = depthAt(p);
  float level = depth * u_bands;
  float band = floor(level);
  float wet = step(u_shore, depth);

  vec3 color = u_paper;
  if (depth >= 2.0 * u_shore) {
    float t = clamp((band / u_bands - 0.1) / 0.8, 0.0, 1.0);
    color = mix(u_shallow, u_deep, t * 0.55);
  }

  // Isóbatas de ancho constante en pantalla: distancia a la curva más cercana medida en píxeles.
  float nearest = floor(level + 0.5);
  float distancePx = abs(level - nearest) / max(fwidth(level), 1e-5);
  bool major = mod(nearest, 4.0) < 0.5;
  float halfWidth = (major ? 0.75 : 0.5) * u_dpr;
  float line = 1.0 - smoothstep(halfWidth - 0.5, halfWidth + 0.5, distancePx);
  color = mix(color, major ? mix(u_contour, u_ink, 0.72) : u_contour, line * wet * step(0.5, nearest));

  // Pulso de sonda desde «Empieza aquí»: un anillo fino que se desvanece.
  if (u_ping >= 0.0) {
    float radius = u_ping * 300.0;
    float ringPx = abs(distance(p, u_origin) - radius) * scale;
    float ring = 1.0 - smoothstep(0.4 * u_dpr, 1.2 * u_dpr, ringPx);
    float fade = (1.0 - u_ping) * (1.0 - u_ping);
    color = mix(color, u_ink, ring * fade * 0.35 * wet);
  }

  fragColor = vec4(color, 1.0);
}
