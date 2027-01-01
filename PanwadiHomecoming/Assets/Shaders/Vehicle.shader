// Vehicles. VehicleFleet draws all of one model in one go, each in its own paint. Paint, glass and metal mirror the sky a little.
// Keep in step with vehicleMaterial in src/vehicles.js of the phone preview.
Shader "Panwadi/Vehicle"
{
    Properties
    {
        // Different for each model.
        [HideInInspector] [NoScaleOffset] _Picture("Picture", 2D) = "white" {}
        // Different for each vehicle, as linear light.
        [HideInInspector] _Paint("Paint", Vector) = (1, 1, 1, 1)
        // Set by VehicleRenderer: the sky as DayCycle has made it, also as linear light.
        [HideInInspector] _Haze("Haze at the horizon", Vector) = (0.58, 0.57, 0.54, 1)
        [HideInInspector] _High("Sky overhead", Vector) = (0.21, 0.38, 0.61, 1)
        [HideInInspector] _Glow("Glow around the sun", Vector) = (1, 0.7, 0.34, 1)
        [HideInInspector] _SunAt("Towards the sun", Vector) = (-0.6, 0.5, -0.62, 0)
        [HideInInspector] _Cover("Share covered by clouds", Range(0, 1)) = 0.22
    }

    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Opaque" "Queue" = "Geometry" }

        HLSLINCLUDE
        #pragma target 3.5
        #pragma multi_compile_instancing
        #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        CBUFFER_START(UnityPerMaterial)
            half4 _Haze;
            half4 _High;
            half4 _Glow;
            float4 _SunAt;
            half _Cover;
        CBUFFER_END

        UNITY_INSTANCING_BUFFER_START(PerVehicle)
            UNITY_DEFINE_INSTANCED_PROP(half4, _Paint)
        UNITY_INSTANCING_BUFFER_END(PerVehicle)

        // See VehicleShapes.cs.
        struct Attributes
        {
            float3 positionOS : POSITION;
            float3 normalOS : NORMAL;
            float2 uv : TEXCOORD0;
            // How much it mirrors, whether the paint covers it, and how much of the sky it sees.
            half4 look : TEXCOORD1;
            UNITY_VERTEX_INPUT_INSTANCE_ID
        };
        ENDHLSL

        Pass
        {
            Name "Vehicle"
            Tags { "LightMode" = "UniversalForward" }

            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _ADDITIONAL_LIGHTS
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            // Metres. A surface looks for shadows so far in front of itself, or the coarse shadow map would draw stripes on it.
            #define SHADOW_GAP 0.1

            TEXTURE2D(_Picture);
            SAMPLER(sampler_Picture);

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv : TEXCOORD0;
                float3 positionWS : TEXCOORD1;
                float3 normalWS : TEXCOORD2;
                // The paint, or white where there is none. Then how much of the sky it sees.
                half4 paint : TEXCOORD3;
                // How much it mirrors, and the haze.
                half2 glossAndFog : TEXCOORD4;
            };

            half3 LightOfLamps(float3 position, half3 normal)
            {
                half3 sum = 0.0;
                #if defined(_ADDITIONAL_LIGHTS)
                int count = GetAdditionalLightsCount();
                for (int i = 0; i < count; i++)
                {
                    Light lamp = GetAdditionalLight(i, position);
                    sum += lamp.color * (lamp.distanceAttenuation * saturate(dot(normal, lamp.direction)));
                }
                #endif
                return sum;
            }

            // Haze at the horizon, the colour of the sky above it, and dark ground below.
            half3 MirroredSky(float up)
            {
                half3 sky = lerp(_Haze.rgb, _High.rgb, smoothstep(0.0, 0.7, up));
                return lerp(_Haze.rgb * 0.32, sky, smoothstep(-0.1, 0.08, up));
            }

            Varyings Vertex(Attributes input)
            {
                UNITY_SETUP_INSTANCE_ID(input);

                Varyings output;
                output.positionWS = TransformObjectToWorld(input.positionOS);
                output.positionCS = TransformWorldToHClip(output.positionWS);
                output.normalWS = TransformObjectToWorldNormal(input.normalOS);
                output.uv = input.uv;
                output.paint = half4(lerp(1.0, UNITY_ACCESS_INSTANCED_PROP(PerVehicle, _Paint).rgb, input.look.y), input.look.z);
                output.glossAndFog = half2(input.look.x, ComputeFogFactor(output.positionCS.z));
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                half openness = input.paint.a;
                half3 color = SAMPLE_TEXTURE2D(_Picture, sampler_Picture, input.uv).rgb * input.paint.rgb * lerp(0.3, 1.0, openness);

                float3 normal = normalize(input.normalWS);
                Light sun = GetMainLight(TransformWorldToShadowCoord(input.positionWS + normal * SHADOW_GAP), input.positionWS, half4(1.0, 1.0, 1.0, 1.0));
                color *= sun.color * (sun.shadowAttenuation * saturate(dot(normal, sun.direction))) + max(0.0, SampleSH(normal)) + LightOfLamps(input.positionWS, normal);

                // The flatter one looks at a surface, the more it mirrors. In sunshine it flashes where it throws the sun into the eye.
                float3 towardsEye = GetWorldSpaceNormalizeViewDir(input.positionWS), mirrored = reflect(-towardsEye, normal);
                half mirroring = input.glossAndFog.x * openness, slant = 1.0 - saturate(dot(towardsEye, normal));
                color = lerp(color, MirroredSky(mirrored.y), mirroring * (0.07 + 0.7 * slant * slant * slant * slant));
                float flash = pow(max(0.0, dot(mirrored, _SunAt.xyz)), 160.0) * smoothstep(0.0, 0.1, _SunAt.y);
                color += _Glow.rgb * half(mirroring * mirroring * 1.6 * (1.0 - _Cover) * flash);

                return half4(MixFog(color, input.glossAndFog.y), 1.0);
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode" = "ShadowCaster" }

            // The bed of the pickup and the load of the trolley have faces on one side only.
            Cull Off
            ColorMask 0

            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"

            // Set by the render pipeline.
            float3 _LightDirection;

            float4 Vertex(Attributes input) : SV_POSITION
            {
                UNITY_SETUP_INSTANCE_ID(input);

                // Moved a little away from the sun, but not inwards as usual: a motorcycle is only two or three pixels thick in the shadow map and would get lost.
                float3 position = TransformObjectToWorld(input.positionOS) + _LightDirection * _ShadowBias.x;
                return ApplyShadowClamping(TransformWorldToHClip(position));
            }

            half4 Fragment() : SV_Target
            {
                return 0.0;
            }
            ENDHLSL
        }
    }
}
