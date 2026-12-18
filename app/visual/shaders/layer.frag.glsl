// Vidrio con borde de Fresnel, rejilla de datos y un barrido de luz animado.
uniform vec3 uColor;
uniform float uTime;
uniform float uOpacity;
uniform float uIntensity;
uniform float uGrid;
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;

void main() {
  float facing = abs(dot(normalize(vNormal), normalize(vViewDir)));
  float fresnel = pow(1.0 - facing, 2.4);

  vec2 cell = vUv * uGrid;
  vec2 grid = abs(fract(cell - 0.5) - 0.5) / fwidth(cell);
  float line = 1.0 - min(min(grid.x, grid.y), 1.0);

  float sweep = exp(-pow((fract(vUv.x * 0.5 + vUv.y * 0.5 - uTime * 0.12) - 0.5) * 14.0, 2.0));

  vec3 color = uColor * (0.45 + 0.9 * fresnel + 0.35 * line + 0.45 * sweep + 0.6 * uIntensity);
  float alpha = uOpacity * (0.55 + 0.45 * fresnel) + 0.22 * line + 0.18 * sweep + 0.25 * uIntensity;
  gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.95));
}
