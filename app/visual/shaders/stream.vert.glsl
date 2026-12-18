// Flujo ascendente de registros: la posición se calcula en la GPU a partir de una semilla.
attribute float aSeed;
attribute float aSpeed;
uniform float uTime;
uniform float uHeight;
uniform float uRadius;
uniform float uSize;
uniform float uPixelRatio;
varying float vProgress;

void main() {
  float progress = fract(aSeed * 17.0 + uTime * aSpeed);
  float angle = aSeed * 43.98 + progress * 2.6;
  float radius = uRadius * (0.2 + 0.8 * fract(aSeed * 13.17)) * (1.0 - 0.4 * progress);
  vec3 p = vec3(cos(angle) * radius, (progress - 0.5) * uHeight, sin(angle) * radius);
  vProgress = progress;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = uSize * uPixelRatio * (0.55 + 0.45 * fract(aSeed * 7.31)) / -mvPosition.z;
}
