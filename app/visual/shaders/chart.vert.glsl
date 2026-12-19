#version 300 es
// Triángulo que cubre todo el lienzo; la carta se calcula por píxel en el fragment shader.
in vec2 a_position;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
