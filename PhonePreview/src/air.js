// What the hour and the weather change on every surface: the light of lamps at night, wet ground, and the colours of the sky that water mirrors.
import { Color, ShaderChunk, Vector3, Vector4 } from 'three';

/** All materials read the same values, so a change shows everywhere at once. */
export const air = {
  haze: { value: new Color() },
  low: { value: new Color() },
  high: { value: new Color() },
  /** Colour of the sky around the sun. */
  glow: { value: new Color() },
  sunAt: { value: new Vector3(0, 1, 0) },
  moonAt: { value: new Vector3(0, -1, 0) },
  /** Picture whose dots are brighter than 0.7 in three tenths of its area, and so on. */
  clouds: { value: null },
  /** Share of the sky that the clouds cover, 0 to 1. */
  cover: { value: 0 },
  /** 0 is dry, 1 is wet with puddles. */
  wet: { value: 0 },
  /** Seconds since the start, for everything that moves by itself. */
  clock: { value: 0 },
  /** Colour and strength of the lamps. Black by day. */
  lampLight: { value: new Color(0, 0, 0) },
  /** The village from above: direction to the lamps times the root of their strength, and the height of the ground. */
  lampMap: { value: null },
  /** West and north edge of that picture, and one divided by its width and depth in metres. */
  lampArea: { value: new Vector4(0, 0, 1, 1) }
};

// The heights in the picture of the lamps, in metres. Keep in step with tools/night.mjs.
const LowestGround = -16;
const GroundRange = 32;
// A lamp on a pole lights walls up to a little above itself.
const LampsReachUp = 6.5;

const change = (name, from, to) => {
  const before = ShaderChunk[name];
  ShaderChunk[name] = before.replace(from, found => to.replace('$&', () => found));
  if (ShaderChunk[name] === before) throw new Error(`three.js has changed its ${name}.`);
};

change('lights_pars_begin', /$/, `
#ifdef WETTING
uniform float wet;
uniform vec3 lampLight;
uniform vec4 lampArea;
uniform sampler2D lampMap;
vec3 fromLamps( const in vec3 spot, const in vec3 facing ) {
	if ( lampLight.g <= 0.0 ) return vec3( 0.0 );
	// A step in front of a wall, or it would get the light that falls behind it.
	vec4 lamps = textureLod( lampMap, ( spot.xz + facing.xz * 0.6 - lampArea.xy ) * lampArea.zw, 0.0 );
	vec3 towards = lamps.xyz * 2.0 - 1.0;
	float strength = dot( towards, towards ), above = spot.y - ( lamps.a * ${GroundRange.toFixed(1)} + ${LowestGround.toFixed(1)} );
	return lampLight * ( strength * ( 0.45 + 0.55 * max( 0.0, dot( facing, towards ) / sqrt( strength + 1e-5 ) ) ) * smoothstep( ${LampsReachUp.toFixed(1)}, 3.0, above ) );
}
#endif
`);
change('lights_fragment_begin', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', `$&
	#ifdef WETTING
		irradiance += fromLamps( ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz, inverseTransformDirection( geometryNormal, viewMatrix ) );
	#endif
`);
change('lights_lambert_fragment', /^/, `
#ifdef WETTING
	diffuseColor.rgb *= 1.0 - WETTING * wet;
#endif
`);
change('lights_lambert_pars_fragment', /^/, `
#ifdef PUDDLES
uniform sampler2D clouds;
uniform vec3 haze, high;
#endif
`);
// Wet ground mirrors the sky, most of all in puddles and where one looks along it.
change('opaque_fragment', /^/, `
#ifdef PUDDLES
	if ( wet > 0.0 ) {
		vec3 towardsEye = normalize( vViewPosition ), onMap = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		float puddle = wet * smoothstep( 0.7, 0.8, texture2D( clouds, onMap.xz * 0.085 ).r ) * ( PUDDLES );
		vec3 flat_ = normalize( mix( normal, viewMatrix[ 1 ].xyz, puddle ) );
		float mirror = ( 0.03 + 0.97 * pow( 1.0 - clamp( dot( towardsEye, flat_ ), 0.0, 1.0 ), 4.0 ) ) * mix( 0.22, 0.85, puddle ) * wet;
		vec3 mirrored = inverseTransformDirection( reflect( - towardsEye, flat_ ), viewMatrix );
		outgoingLight = mix( outgoingLight * ( 1.0 - 0.3 * puddle ), mix( haze, high, smoothstep( 0.0, 0.6, mirrored.y ) ), mirror );
	}
#endif
`);

/**
 * Makes a material take part in all this.
 * @param change  further changes to its shader
 * @param wetting how much darker it gets in the rain, 0 to 1
 * @param puddles for ground that mirrors the sky when it is wet: GLSL code that says how much of it can lie under water, 0 to 1
 * @param kind    materials whose shaders are changed differently need different names
 */
export function inAir(material, { change, wetting = 0.35, puddles, kind = '' } = {}) {
  material.defines = { ...material.defines, WETTING: wetting.toFixed(2), ...(puddles && { PUDDLES: puddles }) };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, air);
    if (change) change(shader);
  };
  material.customProgramCacheKey = () => `in air ${kind}`;
  return material;
}
