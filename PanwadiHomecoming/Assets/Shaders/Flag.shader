// The flags of the temples. They wave in the wind. Keep in step with flagMaterial in src/world.js of the phone preview.
Shader "Panwadi/Flag"
{
    Properties
    {
        [NoScaleOffset] _Picture("Picture", 2D) = "white" {}
        // Where the cloth lies in the picture, as shares of its width. The left edge of the cloth is at the pole.
        _Left("Left edge of the cloth", Range(0, 1)) = 0
        _Width("Width of the cloth", Range(0, 1)) = 1
    }

    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Opaque" "Queue" = "Geometry" }

        HLSLINCLUDE
        #pragma target 3.5
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        CBUFFER_START(UnityPerMaterial)
            float _Left;
            float _Width;
        CBUFFER_END

        struct Attributes
        {
            float3 positionOS : POSITION;
            float3 normalOS : NORMAL;
            float2 uv : TEXCOORD0;
        };

        // Where a spot of the cloth is at the moment. The further it is from the pole, the more it moves.
        float3 Wave(Attributes input)
        {
            float3 position = TransformObjectToWorld(input.positionOS);
            float loose = (input.uv.x - _Left) / _Width, beat = _Time.y * 5.2 + position.x * 0.7;
            // To both sides of the wind, which blows towards 118 degrees, as in TempleMesh.cs.
            position.xz += float2(-0.47, -0.88) * (loose * (0.13 * sin(beat - loose * 6.0) + 0.05 * sin(beat * 1.7 - loose * 9.0)));
            position.y += loose * 0.05 * sin(beat * 0.6 - loose * 3.0);
            return position;
        }
        ENDHLSL

        Pass
        {
            Name "Flag"
            Tags { "LightMode" = "UniversalForward" }

            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_vertex _ _ADDITIONAL_LIGHTS
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            TEXTURE2D(_Picture);
            SAMPLER(sampler_Picture);

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv : TEXCOORD0;
                float3 positionWS : TEXCOORD1;
                half3 normalWS : TEXCOORD2;
                // Light of the lamps, and the haze.
                half4 lampsAndFog : TEXCOORD3;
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

            Varyings Vertex(Attributes input)
            {
                Varyings output;
                output.positionWS = Wave(input);
                output.positionCS = TransformWorldToHClip(output.positionWS);
                output.normalWS = TransformObjectToWorldNormal(input.normalOS);
                output.uv = input.uv;
                output.lampsAndFog = half4(LightOfLamps(output.positionWS, output.normalWS), ComputeFogFactor(output.positionCS.z));
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                half3 color = SAMPLE_TEXTURE2D(_Picture, sampler_Picture, input.uv).rgb, normal = normalize(input.normalWS);
                Light sun = GetMainLight(TransformWorldToShadowCoord(input.positionWS), input.positionWS, half4(1.0, 1.0, 1.0, 1.0));
                color *= sun.color * (sun.shadowAttenuation * saturate(dot(normal, sun.direction))) + max(0.0, SampleSH(normal)) + input.lampsAndFog.rgb;
                return half4(MixFog(color, input.lampsAndFog.a), 1.0);
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode" = "ShadowCaster" }

            ColorMask 0

            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"

            // Set by the render pipeline.
            float3 _LightDirection;

            float4 Vertex(Attributes input) : SV_POSITION
            {
                // Moved a little away from the sun, or the cloth would lie in its own shadow.
                float3 position = Wave(input) + _LightDirection * _ShadowBias.x;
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
