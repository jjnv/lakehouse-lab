uniform float uAlpha;
varying vec3 vColor;

void main() {
  float d = length(gl_PointCoord - 0.5);
  float core = smoothstep(0.18, 0.0, d);
  float halo = smoothstep(0.5, 0.0, d) * 0.55;
  gl_FragColor = vec4(vColor * (1.0 + core), (core + halo) * uAlpha);
}
