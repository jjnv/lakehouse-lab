// Marca de nodo: un cuadrado plano frente a la cámara ortográfica; el fragmento dibuja el símbolo.
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
