// Sonda: punto del tono con un halo de papel que lo separa de la línea discontinua.
uniform vec3 uPaper;
uniform float uAlpha;
varying vec3 vColor;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float aa = fwidth(d);
  float core = 1.0 - smoothstep(0.48 - aa, 0.48 + aa, d);
  float halo = 1.0 - smoothstep(0.94 - aa, 0.94 + aa, d);
  gl_FragColor = vec4(mix(uPaper, vColor, core), halo * uAlpha);
}
