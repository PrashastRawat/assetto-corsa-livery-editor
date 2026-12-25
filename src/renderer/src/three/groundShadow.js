// The car's shadow on the ground, drawn once into a texture and then just shown.
//
// The car is drawn flat, straight from above, each point as dark as it is
// close to the ground. Two shades in two colour channels: red reaches high and
// becomes the wide soft shadow, green only knows the last few centimetres and
// becomes the dark patch right where the tyres touch the floor.

import * as THREE from 'three'

const SIZE = 1024 // pixels
const BLUR_PASSES = 3

const target = () => new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false })

/**
 * @param {THREE.WebGLRenderer} gl
 * @param {THREE.Scene} scene
 * @param {THREE.Object3D} car  the only thing in the scene that casts this shadow
 * @param {number} ground       width and depth of the shadow picture (metres), centred on 0, 0
 * @returns {THREE.Mesh} lies on the ground; call its dispose() when done
 */
export function groundShadow(gl, scene, car, ground) {
  const flatten = new THREE.ShaderMaterial({
    uniforms: { ground: { value: ground } },
    vertexShader: `uniform float ground; varying float height;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  height = world.y;
  gl_Position = vec4(world.xz / ground * 2.0, 0.0, 1.0);
}`,
    fragmentShader: `varying float height;
void main() { gl_FragColor = vec4(clamp(1.0 - height / 1.3, 0.0, 1.0), clamp(1.0 - height / 0.09, 0.0, 1.0), 0.0, 1.0); }`,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation, // the lowest part of the car decides
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor
  })
  const blur = new THREE.ShaderMaterial({
    uniforms: { picture: { value: null }, direction: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D picture; uniform vec2 direction; varying vec2 vUv;
void main() {
  vec2 sum = vec2(0.0);
  float weights = 0.0;
  for (int i = -8; i <= 8; i++) {
    float w = exp(-float(i * i) / 24.0);
    vec2 step = direction * float(i);
    sum += w * vec2(texture2D(picture, vUv + step * 3.0).r, texture2D(picture, vUv + step * 0.6).g);
    weights += w;
  }
  gl_FragColor = vec4(sum / weights, 0.0, 1.0);
}`,
    depthTest: false,
    depthWrite: false
  })

  let [from, to] = [target(), target()]
  const everything = new THREE.OrthographicCamera(-50, 50, 50, -50, 0, 200) // only so nothing is skipped as "off screen"
  everything.position.y = 100
  everything.lookAt(0, 0, 0)

  // Draw the scene with everything but the car hidden.
  const hidden = scene.children.filter((child) => child !== car && child.visible)
  const saved = { background: scene.background, material: scene.overrideMaterial, target: gl.getRenderTarget() }
  hidden.forEach((child) => (child.visible = false))
  scene.background = null
  scene.overrideMaterial = flatten
  try {
    gl.setRenderTarget(from)
    gl.clear()
    gl.render(scene, everything)
  } finally {
    hidden.forEach((child) => (child.visible = true))
    scene.background = saved.background
    scene.overrideMaterial = saved.material
  }
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur)
  quad.frustumCulled = false
  for (let pass = 0; pass < BLUR_PASSES * 2; pass++) {
    blur.uniforms.picture.value = from.texture
    blur.uniforms.direction.value.set(pass % 2 ? 0 : 1 / SIZE, pass % 2 ? 1 / SIZE : 0)
    gl.setRenderTarget(to)
    gl.render(quad, everything)
    ;[from, to] = [to, from]
  }
  gl.setRenderTarget(saved.target)
  to.dispose()
  quad.geometry.dispose()
  blur.dispose()
  flatten.dispose()

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(ground, ground).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { picture: { value: from.texture }, ground: { value: ground } },
      vertexShader: `uniform float ground; varying vec2 vPicture;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPicture = world.xz / ground + 0.5;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
      fragmentShader: `uniform sampler2D picture; varying vec2 vPicture;
void main() {
  vec2 shade = texture2D(picture, vPicture).rg;
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - (1.0 - 0.85 * smoothstep(0.0, 0.9, shade.r)) * (1.0 - 0.9 * shade.g));
}`,
      transparent: true,
      depthWrite: false
    })
  )
  shadow.position.y = 0.002
  shadow.dispose = () => {
    from.dispose()
    shadow.geometry.dispose()
    shadow.material.dispose()
  }
  return shadow
}
