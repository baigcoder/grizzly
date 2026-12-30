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
  skipDarkLamps();
  THREE.ShaderChunk.envmap_physical_pars_fragment =
    '#ifdef USE_ENVMAP\n' + DECLARE + '#endif\n' + chunk.replace('textureCubeUV( envMap, reflectVec, roughness )', 'textureCubeUV( envMap, turnStudio( reflectVec ), roughness )');
}

/**
 * Lamps that add nothing to a pixel are skipped: one that is switched off (the glint, nearly always) or that shines on
 * the far side of the surface (the back light, on everything facing the camera). three works every lamp out for every
 * pixel whatever it gives. The picture is the same; what this saves pays for the full brushed metal on phones.
 */
function skipDarkLamps() {
  const loop = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const start = chunk.indexOf('getDirectionalLightInfo(');
  const call = chunk.indexOf(loop, start);
  if (start < 0 || call < 0) return;
  THREE.ShaderChunk.lights_fragment_begin =
    chunk.slice(0, call) +
    `if ( directLight.color.g > 0.0 && max( dot( geometryNormal, directLight.direction ), dot( nonPerturbedNormal, directLight.direction ) ) > 0.0 ) ${loop}` +
    chunk.slice(call + loop.length);
}

/**
 * The turning marks of the bare ends run in true circles round the can's axis. three guesses their direction once per
 * triangle, which drew the base as a fan of facets on a phone's lighter can. `ROUND` keeps the proportion its guess had
 * on these profiles (they are far longer round than across), which is what spreads a lamp into a bright ring.
 */
const ROUND = 0.2;
function turnedMarks(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCanAxis;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vCanAxis = vec3( 0.0, 1.0, 0.0 );
      #ifdef USE_INSTANCING
        vCanAxis = mat3( instanceMatrix ) * vCanAxis;
      #endif
      vCanAxis = normalMatrix * vCanAxis;`
    );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCanAxis;')
    .replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace(
        /mat3 tbn = getTangentFrame\([\s\S]*?\n\t*\);/,
        `vec3 markRound = cross( vCanAxis, normal );
        markRound /= max( length( markRound ), 1e-4 );
        mat3 tbn = mat3( markRound * ${ROUND.toFixed(2)}, cross( normal, markRound ), normal );`
      )
    );
}

/** Lets a plain material follow the moving studio (the label's own shader adds the uniform itself). */
export function followStudio(material: THREE.Material, turned = false) {
  material.customProgramCacheKey = () => (turned ? 'gz-live-light-turned' : 'gz-live-light');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStudioTurn = studioTurn;
    if (turned) turnedMarks(shader);
  };
}
