import * as THREE from 'three';

/**
 * The picture's finish, applied inside every material instead of in a screen pass: ACES tone mapping, then a light
 * product grade (inks a touch richer, blacks a touch deeper).
 *
 * Doing it per material means the canvas's own multisampling averages finished colours. The old path averaged raw HDR
 * light first and compressed it afterwards, so one hot sample on a rim won the whole pixel and every bright edge
 * stair-stepped. It also saves a full-screen half-float target and two passes.
 *
 * three has one documented hook for this: `CustomToneMapping`, a stub in its tone mapping chunk.
 */
const STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
const GRADE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
	color = ACESFilmicToneMapping( color );
	// the grade works on display values (gamma 2.2 is close enough to sRGB for a mild curve)
	vec3 shown = pow( max( color, vec3( 0.0 ) ), vec3( 1.0 / 2.2 ) );
	shown = mix( vec3( dot( shown, vec3( 0.299, 0.587, 0.114 ) ) ), shown, 1.12 );
	shown = ( shown - 0.5 ) * 1.05 + 0.5;
	return pow( clamp( shown, 0.0, 1.0 ), vec3( 2.2 ) );
}`;

/** Gives a renderer the site's tone and grade. Call before anything compiles. */
export function applyTone(renderer: THREE.WebGLRenderer, exposure: number) {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes(STUB)) THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(STUB, GRADE);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = exposure;
}
