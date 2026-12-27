// The floor: it mirrors the car, and can be wet.
//
// three.js's Reflector draws the scene a second time from below the floor
// into a texture. Our shader decides how much of that mirror picture each spot
// shows: polished paint a little, blurred; dry concrete almost nothing; water
// is a clear mirror with small ripples, clearer the flatter you look at it,
// like real water (the "Fresnel effect").
//
// The light on the floor comes from the place's own photo from above
// (three/places.js); a photo scan of concrete or asphalt (assets/places) adds
// the fine grain.

import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { DECODE } from './places.js'

const SHADER = {
  name: 'PlaceFloor',
  uniforms: {
    color: { value: null }, // the first three are filled in by Reflector
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    lit: { value: null },
    area: { value: new THREE.Vector2() },
    middle: { value: new THREE.Vector2() },
    lamps: { value: new THREE.Matrix3() },
    scan: { value: null },
    bumps: { value: null },
    tile: { value: 5 },
    grain: { value: 0 },
    wet: { value: 0 },
    polish: { value: new THREE.Vector3() },
    fade: { value: 1000 },
    time: { value: 0 }
  },
  vertexShader: /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vMirror;
varying vec3 vWorld;
void main() {
  vMirror = textureMatrix * vec4(position, 1.0);
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D lit;
uniform sampler2D scan;
uniform sampler2D bumps;
uniform vec2 area;
uniform vec2 middle;
uniform mat3 lamps;
uniform float tile;
uniform float grain;
uniform float wet;
uniform vec3 polish;
uniform float fade;
uniform float time;
varying vec4 vMirror;
varying vec3 vWorld;
${DECODE}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

// The slope of the water: slow swell, and rings where a drop falls every few seconds.
vec2 ripples(vec2 p) {
  vec2 q = p * 5.0 + vec2(time * 0.25, -time * 0.18);
  vec2 slope = vec2(noise(q) - 0.5, noise(q + 31.7) - 0.5) * 0.35;
  for (int i = 0; i < 3; i++) {
    float t = time / 3.5 + float(i) / 3.0;
    float age = fract(t) * 3.5;
    vec2 away = p - (vec2(hash(vec2(floor(t), float(i))), hash(vec2(float(i) + 7.0, floor(t)))) - 0.5) * 9.0;
    float r = length(away);
    float front = r - age * 0.45;
    slope += away / max(r, 0.01) * sin(front * 60.0) * exp(-front * front * 90.0) * exp(-age * 1.3) * 1.2;
  }
  return slope;
}

void main() {
  vec2 p = vWorld.xz;
  vec3 ground = lamps * decodeLight(texture2D(lit, vec2(1.0, -1.0) * (p - middle) / area + 0.5).rgb);

  // The scan, and a second, turned and larger copy that hides that it repeats. Divided by its average, so it only adds grain.
  vec3 weights = vec3(0.3, 0.59, 0.11);
  float grey = dot(mix(texture2D(scan, p / tile).rgb, texture2D(scan, mat2(0.8, 0.6, -0.6, 0.8) * p / (tile * 1.66) + 0.37).rgb, 0.4), weights);
  float average = dot(textureLod(scan, vec2(0.5), 12.0).rgb, weights);
  vec3 bump = texture2D(bumps, p / tile).xyz * 2.0 - 1.0;
  ground *= mix(1.0, grey / average * (bump.z + 0.5 * (bump.x + bump.y)), grain);

  // Water collects in the low, wide patches; the scan's stains make its edge ragged.
  float level = noise(p * 0.42 + 3.1) * 0.62 + noise(p * 1.15 + 9.0) * 0.28 + noise(p * 4.5) * 0.1 - (grey - average) * 0.7 + wet - 1.0;
  float damp = smoothstep(0.42, 0.54, level) * step(0.001, wet);
  float water = smoothstep(0.545, 0.575, level) * step(0.001, wet);
  ground *= mix(1.0, 0.38, damp);

  // The mirror picture: blurred on the floor (12 samples in a spiral, taller than wide, as lights stretch on a rough floor), clear on water.
  vec2 uv = vMirror.xy / vMirror.w;
  float away = length(cameraPosition - vWorld);
  uv += (water * ripples(p) * 0.016 + (1.0 - water) * bump.xy * 0.03 * grain) * min(1.0, 5.0 / away);
  float blur = mix(mix(polish.z, min(polish.z, 0.009), damp), 0.0007, water);
  float mip = clamp(log2(blur * 1536.0 / 2.6), 0.0, 4.0);
  vec3 mirror = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.399963 + hash(p * 91.0) * 6.28 * (1.0 - water);
    mirror += pow(textureLod(tDiffuse, uv + blur * sqrt(float(i) / 12.0) * vec2(cos(a), 2.2 * sin(a)), mip).rgb, vec3(2.2));
  }
  mirror /= 12.0;
  float flatness = 1.0 - abs(normalize(cameraPosition - vWorld).y);
  float shine = mix(mix(polish.x, polish.y, pow(flatness, 3.0)), mix(0.2, 0.92, pow(flatness, 2.0)), max(water, damp * 0.35));

  gl_FragColor = vec4(ground * (1.0 - shine * water) + mirror * shine, 1.0 - smoothstep(fade * 0.6, fade, length(p)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
}

/**
 * @param {object} place  one of PLACES (three/places.js)
 * @param {{ lit: THREE.Texture, scan: THREE.Texture, bumps: THREE.Texture }} textures  the photo from above, and the grain
 */
export function placeFloor(place, { lit, scan, bumps }) {
  const [width, depth] = place.area
  const floor = new Reflector(new THREE.PlaneGeometry(width, depth), { textureWidth: 1536, textureHeight: 1536, multisample: 0, shader: SHADER })
  const target = floor.getRenderTarget()
  const picture = target.texture
  // Store the mirror picture exactly as the screen gets it (tone mapped, sRGB; the shader undoes the sRGB).
  // Otherwise three.js needs a second version of every material's shader and swaps them twice per frame:
  // on a 247 MB car that took most of the frame. "isXRRenderTarget" is its switch for "treat this like the screen".
  target.isXRRenderTarget = true
  picture.type = THREE.UnsignedByteType
  picture.colorSpace = THREE.SRGBColorSpace
  picture.generateMipmaps = true
  picture.minFilter = THREE.LinearMipmapLinearFilter
  const { uniforms } = floor.material
  uniforms.lit.value = lit
  uniforms.area.value.set(width, depth)
  const [x, z] = place.middle ?? [0, 0]
  uniforms.middle.value.set(x, z)
  uniforms.lamps.value.fromArray(place.lamps.flat())
  uniforms.scan.value = scan
  uniforms.bumps.value = bumps
  uniforms.tile.value = place.tile ?? 5
  uniforms.grain.value = place.grain ?? 0
  uniforms.wet.value = place.wet ?? 0
  uniforms.polish.value.set(...place.polish)
  if (place.fade) {
    uniforms.fade.value = place.fade
    floor.material.transparent = true
  }
  floor.rotation.x = -Math.PI / 2
  floor.position.set(x, -0.002, z)
  // The mirror camera sees layer 0 only: not the sticker outline (layer 1, StickerTool.jsx).
  const mirrorCamera = floor.getReflectionCamera.bind(floor)
  floor.getReflectionCamera = (camera) => {
    const mirror = mirrorCamera(camera)
    mirror.layers.set(0)
    return mirror
  }
  return floor
}
