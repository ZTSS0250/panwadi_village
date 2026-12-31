// Bright dots with a faint ring around the lamps. NightLights builds one square for each lamp with all four corners in one place, and this shader pulls them apart.
// Keep in step with glowMaterial in src/lamps.js of the phone preview.
Shader "Panwadi/Lamp Glow"
{
    Properties
    {
        // Set by NightLights.
        _Strength ("Strength", Range(0, 1)) = 0
    }

    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent" "IgnoreProjector" = "True" "RenderPipeline" = "UniversalPipeline" }
        Blend One One
        ZWrite Off
        Cull Off

        Pass
        {
            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/ShaderLibrary/Color.hlsl"

            // As shares of the height of the screen: 2.5 and 220 of 1080 dots.
            #define SMALLEST 0.0023
            #define LARGEST 0.2

            CBUFFER_START(UnityPerMaterial)
                float _Strength;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                // -1 to 1 across the square, and its width in metres.
                float3 place : TEXCOORD0;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 place : TEXCOORD0;
                float share : TEXCOORD1;
            };

            Varyings Vertex(Attributes input)
            {
                float3 middle = TransformWorldToView(TransformObjectToWorld(input.positionOS.xyz));
                float away = max(0.5, -middle.z), width = input.place.z;
                // So many metres fill the height of the screen at this distance.
                float view = 2.0 * away / unity_CameraProjection._m11;

                Varyings output;
                output.positionCS = TransformWViewToHClip(middle + float3(input.place.xy * (0.5 * clamp(width, SMALLEST * view, LARGEST * view)), 0.0));
                output.place = input.place.xy;
                // From afar a lamp stays a small dot and gets weaker instead of smaller. Then the haze takes it, by linear fog as DayCycle sets it.
                output.share = _Strength * min(1.0, width / (SMALLEST * view)) * saturate(away * unity_FogParams.z + unity_FogParams.w);
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                float away = length(input.place), glow = 0.9 * (1.0 - smoothstep(0.03, 0.07, away)) + 0.34 * PositivePow(saturate(1.0 - away), 3.5);
                // The preview adds this to colours as they are on the screen, not to linear light.
                half3 onScreen = half3(1.0, 0.8, 0.5) * half(glow * input.share);
                return half4(FastSRGBToLinear(onScreen), 0.0);
            }
            ENDHLSL
        }
    }
}
