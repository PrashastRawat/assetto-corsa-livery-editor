// The SHAPE of a parsed kn5 model: what src/main/kn5/parseKn5.js produces
// and what the 3D view in src/renderer/src/three/ consumes.
//
// JavaScript has no built-in way to declare "an object with these fields",
// so the @typedef comments below document it. Editors like VS Code read them
// and show the fields when you hover or autocomplete.

/** How a material mixes with what is behind it (kn5 "blend mode" byte). */
export const BLEND_MODE = {
  OPAQUE: 0,
  ALPHA_BLEND: 1, // see-through, e.g. glass
  ALPHA_TO_COVERAGE: 2 // cut-out edges, e.g. grilles and meshes
}

/** The three kinds of node in a kn5 node tree. */
export const NODE_TYPE = {
  BASE: 'base', // an empty "group" with a position/rotation, holds children
  MESH: 'mesh', // actual triangles
  SKINNED_MESH: 'skinnedMesh' // triangles bent by bones (drivers, rarely cars)
}

/**
 * @typedef {object} Kn5Model
 * @property {number} version        kn5 format version (5 or 6)
 * @property {Kn5Texture[]} textures  images embedded in the file
 * @property {Kn5Material[]} materials
 * @property {Kn5Node} root           top of the node tree
 * @property {string[]} warnings      non-fatal oddities found while parsing
 */

/**
 * @typedef {object} Kn5Texture
 * @property {string} name          e.g. "Carpaint.dds"; materials refer to it by this name
 * @property {'dds'|'png'|'jpg'|'unknown'} format  detected from the first bytes
 * @property {Uint8Array} bytes     the image file exactly as stored
 */

/**
 * @typedef {object} Kn5Material
 * @property {string} name          e.g. "EXT_Carpaint"
 * @property {string} shader        Assetto Corsa shader, e.g. "ksPerPixelMultiMap_damage_dirt"
 * @property {number} blendMode     one of BLEND_MODE
 * @property {boolean} alphaTested  true = pixels below an alpha threshold are cut away
 * @property {number} depthMode
 * @property {Kn5MaterialProperty[]} properties  shader settings, e.g. ksDiffuse = 0.4
 * @property {Kn5Sampler[]} samplers              which texture goes in which slot
 */

/**
 * @typedef {object} Kn5MaterialProperty
 * @property {string} name     e.g. "ksDiffuse", "ksAlphaRef", "ksEmissive"
 * @property {number} value    most properties are a single number...
 * @property {number[]} vec2   ...some use 2, 3 or 4 numbers instead (ksEmissive uses vec3)
 * @property {number[]} vec3
 * @property {number[]} vec4
 */

/**
 * @typedef {object} Kn5Sampler
 * @property {string} name     the shader's slot name, e.g. "txDiffuse", "txNormal", "txMaps"
 * @property {number} slot
 * @property {string} texture  name of a Kn5Texture
 */

/**
 * @typedef {object} Kn5Node
 * @property {'base'|'mesh'|'skinnedMesh'} type
 * @property {string} name
 * @property {boolean} active
 * @property {Kn5Node[]} children
 * @property {number[]} [matrix]  base nodes: 4x4 transform, 16 numbers
 * @property {Kn5Mesh} [mesh]     mesh and skinnedMesh nodes
 */

/**
 * @typedef {object} Kn5Mesh
 * @property {Float32Array} positions  x,y,z per vertex
 * @property {Float32Array} normals    x,y,z per vertex (direction the surface faces)
 * @property {Float32Array} uvs        u,v per vertex (where on the texture this point is)
 * @property {Uint16Array} indices     3 vertex numbers per triangle
 * @property {number} materialId       index into Kn5Model.materials
 * @property {boolean} castShadows
 * @property {boolean} visible
 * @property {boolean} transparent
 * @property {number} layer
 * @property {number} [lodIn]          distance range where this mesh is drawn
 * @property {number} [lodOut]
 * @property {{center: number[], radius: number}} [boundingSphere]
 * @property {{name: string, matrix: number[]}[]} [bones]  skinned meshes only
 */
