import * as THREE from 'three';

/**
 * Light that moves in real time. The cans mirror a small studio (studioEnv.ts); turning that studio about the vertical
 * axis makes every softbox travel: the streak slides round the wall, the glint runs along the rim, the lid catches the
 * light and lets it go, each by the physics of the surface it lands on. Moving a lamp and not repainting a highlight is
 * what makes metal look like metal.
 *
 * Trigger: the pointer (or the phone's tilt) and a slow drift of its own; still under reduced motion.
 * WebGL: one shared uniform, read by three's own reflection lookup. A material that is not registered here leaves it at
 * 0, which is no turn at all. uStudioLift raises what a surface mirrors, like a white card laid low in front of the set:
 * a pack is seen from above, so without it every wall in it mirrors the dark floor.
 */
export const studioTurn = { value: 0 };

const DECLARE = `uniform float uStudioTurn;
uniform float uStudioLift;
vec3 turnStudio( const in vec3 v ) {
	float s = sin( uStudioTurn );
	float c = cos( uStudioTurn );
	return vec3( c * v.x + s * v.z, v.y + uStudioLift, c * v.z - s * v.x );
}
`;

/** Teaches three's reflection lookup to turn. Call before anything compiles; safe to call again. */
export function enableStudioTurn() {
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
  if (chunk.includes('turnStudio')) return;
  THREE.ShaderChunk.envmap_physical_pars_fragment =
    '#ifdef USE_ENVMAP\n' + DECLARE + '#endif\n' + chunk.replace('textureCubeUV( envMap, reflectVec, roughness )', 'textureCubeUV( envMap, turnStudio( reflectVec ), roughness )');
}

/** Lets a plain material follow the moving studio (the label's own shader adds the uniform itself). */
export function followStudio(material: THREE.Material) {
  material.customProgramCacheKey = () => 'gz-live-light';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStudioTurn = studioTurn;
  };
}
