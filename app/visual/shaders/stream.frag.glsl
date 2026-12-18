// Cada registro cambia de color al refinarse: bronze → silver → gold.
uniform vec3 uBronze;
uniform vec3 uSilver;
uniform vec3 uGold;
uniform float uAlpha;
varying float vProgress;

void main() {
  float d = length(gl_PointCoord - 0.5);
  float glow = smoothstep(0.5, 0.0, d);
  glow *= glow;
  vec3 color = vProgress < 0.5
    ? mix(uBronze, uSilver, vProgress * 2.0)
    : mix(uSilver, uGold, (vProgress - 0.5) * 2.0);
  float fade = smoothstep(0.0, 0.1, vProgress) * (1.0 - smoothstep(0.88, 1.0, vProgress));
  gl_FragColor = vec4(color, glow * fade * uAlpha);
}
