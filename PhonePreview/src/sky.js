// The sky: its colours from the horizon up, the sun, the moon, stars and clouds that drift with the wind.
import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { air } from './air.js';

/** Colours of the clouds and how clearly the stars and the moon show. */
export const skyLook = { cloudLight: { value: new Color() }, cloudShade: { value: new Color() }, stars: { value: 0 }, flash: { value: 0 } };

export function createSky() {
  const sky = new Mesh(new SphereGeometry(800, 32, 20), new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { ...air, ...skyLook },
    vertexShader: 'varying vec3 vDirection;\nvoid main() {\n  vDirection = position;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
    fragmentShader: `uniform vec3 high, low, haze, glow, sunAt, moonAt, cloudLight, cloudShade;
uniform float cover, stars, clock, flash;
uniform sampler2D clouds;
varying vec3 vDirection;

float random(vec3 cell) {
  cell = fract(cell * 0.1031);
  cell += dot(cell, cell.yzx + 33.33);
  return fract((cell.x + cell.y) * cell.z);
}

void main() {
  vec3 direction = normalize(vDirection);
  float towardsSun = max(dot(direction, sunAt), 0.0), up = max(direction.y, 0.0);
  vec3 color = mix(haze, low, smoothstep(0.0, 0.12, up));
  color = mix(color, high, smoothstep(0.06, 0.62, up));
  // The evening sky glows on the side of the sun.
  color += glow * (0.3 * pow(towardsSun, 5.0) * (1.0 - up) * smoothstep(0.35, 0.0, abs(sunAt.y)) + 0.18 * pow(towardsSun, 24.0));

  // Clouds lie on a flattened dome, so they get smaller towards the horizon.
  float density = 0.0;
  if (direction.y > 0.0) {
    vec2 at = direction.xz / (direction.y + 0.24) * 0.17 + clock * vec2(0.0011, 0.0004), sunwards = normalize(sunAt.xz + vec2(1e-4)) * 0.02;
    float large = texture2D(clouds, at).r, thick = large * 0.78 + texture2D(clouds, at * 3.1 + clock * vec2(0.0009, -0.0006)).r * 0.22;
    density = smoothstep(1.0 - cover, 1.22 - cover * 0.85, thick) * smoothstep(0.0, 0.1, direction.y);
    // Bright where the cloud gets thinner towards the sun.
    float light = clamp(0.62 + (large - texture2D(clouds, at + sunwards).r) * 2.2 - 0.45 * density * cover, 0.0, 1.0);
    vec3 cloud = mix(cloudShade, cloudLight, light) + glow * 0.35 * pow(towardsSun, 6.0) * (1.0 - density * 0.6);
    color = mix(color, cloud, density);
  }

  float open = 1.0 - density;
  color += glow * (smoothstep(0.99955, 0.9999, towardsSun) * 2.0 + 0.55 * pow(towardsSun, 900.0)) * open;
  if (stars > 0.0) {
    // One star in some of the small cells of a grid around the camera.
    vec3 grid = direction * 90.0, cell = floor(grid), middle = 0.3 + 0.4 * vec3(random(cell), random(cell + 7.0), random(cell + 13.0));
    float shown = step(0.955, random(cell + 31.0)), away = length(fract(grid) - middle), twinkle = 0.75 + 0.25 * sin(clock * 3.0 + 40.0 * random(cell + 3.0));
    color += vec3(0.75, 0.82, 1.0) * (shown * smoothstep(0.15, 0.03, away) * twinkle * (0.25 + 1.1 * pow(random(cell + 5.0), 3.0)) * stars * open * smoothstep(0.02, 0.2, up));
    float towardsMoon = dot(direction, moonAt), disc = smoothstep(0.99972, 0.99979, towardsMoon);
    vec3 face = vec3(0.93, 0.93, 0.87) * (0.72 + 0.28 * smoothstep(0.35, 0.65, texture2D(clouds, direction.xy * 9.0).r));
    color = mix(color + vec3(0.3, 0.36, 0.5) * 0.28 * pow(max(towardsMoon, 0.0), 260.0) * stars, face, disc * stars * (1.0 - 0.85 * density));
  }

  gl_FragColor = vec4(color + flash * vec3(0.55, 0.6, 0.75), 1.0);
  #include <colorspace_fragment>
}`
  }));
  sky.frustumCulled = false;
  // After everything else that is not see-through, so hidden parts of the sky cost nothing.
  sky.renderOrder = 1;
  return sky;
}
