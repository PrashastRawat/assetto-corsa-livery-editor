// "Pick from car": the exact colour of a spot on the car.
//
// Not the colour on screen (that has light and shadow on it: a purple in
// shadow looks dark), but the colour of the livery itself at that spot: the
// material's texture at the UV coordinate that was clicked, times the
// material's colour. For the paint, that texture is the compositor's
// painted image, so stickers and paint colours are picked exactly.
//
// The graphics card does the reading (textures may be compressed, which
// JavaScript can't read): it draws one pixel that samples the texture at
// that UV, into a tiny 1 x 1 image, which is then read back.

import * as THREE from 'three'

let sampler = null

function makeSampler() {
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  target.texture.colorSpace = THREE.SRGBColorSpace // stored like the textures: the bytes are the colour
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      source: { value: null },
      hasSource: { value: false },
      uvAt: { value: new THREE.Vector2() },
      tint: { value: new THREE.Color() }
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D source;
      uniform bool hasSource;
      uniform vec2 uvAt;
      uniform vec3 tint;
      out highp vec4 outColor;
      void main() {
        vec3 color = tint;
        if (hasSource) color *= texture(source, uvAt).rgb;
        outColor = vec4(color, 1.0);
      }`,
    depthTest: false,
    depthWrite: false
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  const scene = new THREE.Scene()
  scene.add(quad)
  return { target, material, scene, camera: new THREE.Camera() }
}

/**
 * The livery colour of `material` at texture coordinate `uv`, as "#rrggbb".
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Material} material
 * @param {THREE.Vector2|undefined} uv   undefined: the material's plain colour
 */
export function readColorAt(renderer, material, uv) {
  sampler ??= makeSampler()
  const u = sampler.material.uniforms
  u.source.value = material.map ?? null
  u.hasSource.value = Boolean(material.map && uv)
  if (uv) u.uvAt.value.copy(uv)
  u.tint.value.copy(material.color ?? new THREE.Color(1, 1, 1))

  const previous = renderer.getRenderTarget()
  const pixel = new Uint8Array(4)
  try {
    renderer.setRenderTarget(sampler.target)
    renderer.render(sampler.scene, sampler.camera)
    renderer.readRenderTargetPixels(sampler.target, 0, 0, 1, 1, pixel)
  } finally {
    renderer.setRenderTarget(previous)
  }
  return `#${[pixel[0], pixel[1], pixel[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
