// The garage floor: polished dark concrete that really mirrors the car.
//
// three.js's Reflector draws the scene a second time from below the floor
// into a texture. A real floor is not a perfect mirror, so our shader reads
// that texture blurred (more in worn patches), and reflects more the flatter
// you look at it, like every polished surface does (the "Fresnel effect").

import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { GARAGE_HALF } from './garageLights.js'

const SHADER = {
  name: 'GarageFloor',
  uniforms: {
    color: { value: null }, // the next three are filled in by Reflector
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    leftColor: { value: new THREE.Color() },
    rightColor: { value: new THREE.Color() },
    brightness: { value: 1 }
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
uniform vec3 color;
uniform sampler2D tDiffuse;
uniform vec3 leftColor;
uniform vec3 rightColor;
uniform float brightness;
varying vec4 vMirror;
varying vec3 vWorld;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec2 p = vWorld.xz;
  float clouds = noise(p * 0.9) * 0.6 + noise(p * 2.7) * 0.3 + noise(p * 9.0) * 0.1;
  float grain = noise(p * 90.0);

  // The mirror picture, blurred: 12 samples in a spiral.
  vec2 uv = vMirror.xy / vMirror.w;
  float blur = mix(0.004, 0.012, clouds);
  vec3 mirror = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.399963;
    mirror += pow(textureLod(tDiffuse, uv + blur * sqrt(float(i) / 12.0) * vec2(cos(a), sin(a)), 1.5).rgb, vec3(2.2));
  }
  mirror /= 12.0;
  float flatness = 1.0 - abs(normalize(cameraPosition - vWorld).y);
  float shine = mix(0.10, 0.62, pow(flatness, 2.5)) * mix(1.1, 0.75, clouds);

  // Light falling on the concrete: a pool under the hexagons, and colour from the wall tubes.
  float pool = 1.0 - smoothstep(2.5, ${GARAGE_HALF.toFixed(1)}, length(p));
  vec3 light = vec3(0.25 + 0.95 * pool) * brightness;
  light += leftColor * exp(-(p.x + ${GARAGE_HALF.toFixed(1)}) * 0.42) * 1.6;
  light += rightColor * exp((p.x - ${GARAGE_HALF.toFixed(1)}) * 0.42) * 1.6;
  vec2 joint = abs(fract(p / 5.5 + 0.5) - 0.5) * 5.5; // expansion joints every 5.5 m
  float seam = smoothstep(0.006, 0.016, min(joint.x, joint.y));
  vec3 concrete = color * (0.7 + 0.5 * clouds + 0.12 * grain) * mix(0.35, 1.0, seam);

  gl_FragColor = vec4(concrete * light + mirror * shine * mix(0.5, 1.0, seam), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
}

/** @param {object} mood  one of MOODS (garageLights.js) */
export function garageFloor(mood) {
  const size = GARAGE_HALF * 2
  // 1024 x 1024 without smoothing is enough: the picture is blurred anyway.
  const floor = new Reflector(new THREE.PlaneGeometry(size, size), { textureWidth: 1024, textureHeight: 1024, multisample: 0, color: 0x3a3a3c, shader: SHADER })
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
  uniforms.leftColor.value.set(mood.left).multiplyScalar(mood.sidePower / 5)
  uniforms.rightColor.value.set(mood.right).multiplyScalar(mood.sidePower / 5)
  uniforms.brightness.value = mood.hexPower / 11
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.002
  // The mirror camera sees layer 0 only: not the sticker outline (layer 1, StickerTool.jsx).
  const mirrorCamera = floor.getReflectionCamera.bind(floor)
  floor.getReflectionCamera = (camera) => {
    const mirror = mirrorCamera(camera)
    mirror.layers.set(0)
    return mirror
  }
  return floor
}
