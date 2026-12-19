// Símbolo de carta náutica: disco de papel, aro del tono y punto central.
// Un eco en tinta marca el resalte; la incidencia emite un pulso de sonar.
uniform vec3 uColor;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform float uIntensity;
uniform float uHot;
uniform float uTime;
varying vec2 vUv;

float ring(float d, float radius, float width, float aa) {
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + aa, abs(d - radius));
}

void main() {
  // El cuadrado mide cuatro radios de lado: d = 1 es el aro del nodo.
  float d = length(vUv * 2.0 - 1.0) * 2.0;
  float aa = fwidth(d);

  float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float rim = ring(d, 1.0, aa * 1.3, aa);
  float core = 0.3 + uIntensity * 0.22;
  float pip = 1.0 - smoothstep(core - aa, core + aa, d);

  float echo = ring(d, 1.34, aa * 1.2, aa) * uIntensity;
  float phase = fract(uTime * 0.45);
  float fade = (1.0 - phase) * (1.0 - phase);
  float ping = ring(d, 1.0 + phase * 0.95, aa * 1.5, aa) * uHot * fade;

  vec4 color = vec4(mix(uInk, uColor, uHot), max(echo, ping) * step(1.0, d));
  color = mix(color, vec4(uPaper, 1.0), disc);
  color = mix(color, vec4(uColor, 1.0), max(rim, pip));
  gl_FragColor = color;
}
