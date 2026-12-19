#version 300 es
// Carta batimétrica: zonas de profundidad teñidas con el color de cada capa del lakehouse,
// isóbatas nítidas con fwidth y pulsos de sonda (automático y del cursor).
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
uniform vec4 u_pings[4];     // x, y, edad 0..1 (< 0 apagado), radio máximo, en unidades de carta
uniform vec4 u_zoneBands;    // banda inicial de almacenamiento, bronze, silver y gold
uniform vec4 u_zoneTints;    // fuerza del tinte de cada capa sobre el papel
uniform float u_zoneStep;    // intensificación por banda dentro de una capa
uniform float u_majorEvery;  // cada cuántas curvas una va en tinta
uniform float u_dpr;
uniform vec3 u_paper;
uniform vec3 u_shallow;
uniform vec3 u_deep;
uniform vec3 u_contour;
uniform vec3 u_ink;
uniform vec3 u_bronze;
uniform vec3 u_silver;
uniform vec3 u_gold;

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

  // Cada capa del lakehouse es una zona de profundidad; dentro de ella el tinte crece con la banda.
  vec3 color = u_paper;
  if (band >= u_zoneBands.x) {
    vec3 tone = u_shallow;
    vec2 zone = vec2(u_zoneBands.x, u_zoneTints.x);
    if (band >= u_zoneBands.w) { tone = u_gold; zone = vec2(u_zoneBands.w, u_zoneTints.w); }
    else if (band >= u_zoneBands.z) { tone = u_silver; zone = vec2(u_zoneBands.z, u_zoneTints.z); }
    else if (band >= u_zoneBands.y) { tone = u_bronze; zone = vec2(u_zoneBands.y, u_zoneTints.y); }
    color = mix(u_paper, tone, clamp(zone.y + (band - zone.x) * u_zoneStep, 0.0, 1.0));
  }

  // Isóbatas de ancho constante en pantalla: distancia a la curva más cercana medida en píxeles.
  float nearest = floor(level + 0.5);
  float distancePx = abs(level - nearest) / max(fwidth(level), 1e-5);
  bool major = mod(nearest, u_majorEvery) < 0.5;
  float halfWidth = (major ? 0.75 : 0.5) * u_dpr;
  float line = 1.0 - smoothstep(halfWidth - 0.5, halfWidth + 0.5, distancePx);
  color = mix(color, major ? mix(u_contour, u_ink, 0.72) : u_contour, line * wet * step(0.5, nearest));

  // Pulsos de sonda: el automático desde «Empieza aquí» y los que deja el cursor.
  for (int i = 0; i < 4; i++) {
    vec4 pulse = u_pings[i];
    if (pulse.z < 0.0) continue;
    float radius = pulse.z * pulse.w;
    float d = distance(p, pulse.xy);
    float ringPx = abs(d - radius) * scale;
    float ring = 1.0 - smoothstep(0.5 * u_dpr, 1.6 * u_dpr, ringPx);
    // Eco interior más tenue, como el segundo retorno del sonar.
    float echoPx = abs(d - radius * 0.62) * scale;
    float echo = 1.0 - smoothstep(0.4 * u_dpr, 1.2 * u_dpr, echoPx);
    float fade = (1.0 - pulse.z) * (1.0 - pulse.z);
    // El agua se oscurece un poco dentro del anillo: la onda «remueve» el fondo.
    float inside = (1.0 - smoothstep(radius * 0.7, radius, d)) * 0.08 * fade;
    color = mix(color, u_deep, inside * wet);
    color = mix(color, u_ink, (ring * 0.58 + echo * 0.22) * fade * max(wet, 0.4));
  }

  fragColor = vec4(color, 1.0);
}
