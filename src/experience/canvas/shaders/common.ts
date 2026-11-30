/**
 * Shared GLSL. Textures are sampled as raw sRGB and the canvas outputs linear
 * (no conversion, no tone mapping), so a WebGL photo matches the DOM <img>
 * pixel for pixel and the handoff between them is invisible.
 */
export const COMMON = /* glsl */ `
  // object-fit: cover with a focal point (0..1). r = view w/h, ir = image w/h.
  vec2 coverUv(vec2 uv, float r, float ir, vec2 focal) {
    vec2 s = r > ir ? vec2(1.0, ir / r) : vec2(r / ir, 1.0);
    vec2 offset = (vec2(1.0) - s) * vec2(focal.x, 1.0 - focal.y);
    return uv * s + offset;
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  // Film grain, very low amplitude (the brief: "subtle, very low opacity").
  vec3 grain(vec3 c, vec2 fragCoord, float t, float amount) {
    float g = hash(fragCoord + fract(t * 7.13) * 91.7) - 0.5;
    return c + g * amount;
  }
  vec3 grade(vec3 c, float temperature, float tint, float exposure) {
    c *= exp2(exposure);
    c.r *= 1.0 + temperature * 0.12;
    c.b *= 1.0 - temperature * 0.12;
    c.g *= 1.0 + tint * 0.06;
    return c;
  }
`;

export const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
