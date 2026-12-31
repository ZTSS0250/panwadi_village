// Falling drops and the rings where they land, for the two particle systems of the rain. Both have the colour of the haze, so they get lighter and darker with the sky behind them.
// Keep in step with src/rain.js of the phone preview.
Shader "Panwadi/Rain"
{
    Properties
    {
        _Brightness ("Times as bright as the haze", Range(0, 2)) = 1.25
        [ToggleUI] _IsRing ("Ring instead of a streak", Float) = 0
    }

    SubShader
    {
        // After the lit windows.
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent+10" "IgnoreProjector" = "True" "PreviewType" = "Plane" "RenderPipeline" = "UniversalPipeline" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Off

        Pass
        {
            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _Brightness;
                float _IsRing;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                half4 color : COLOR;
                float2 uv : TEXCOORD0;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                half4 color : COLOR;
                // -1 to 1 across the particle.
                half2 place : TEXCOORD0;
            };

            Varyings Vertex(Attributes input)
            {
                float3 positionWS = TransformObjectToWorld(input.positionOS.xyz);
                float away = distance(positionWS, GetCameraPositionWS());
                Varyings output;
                output.positionCS = TransformWorldToHClip(positionWS);
                output.color = half4(unity_FogColor.rgb * _Brightness + 0.03, input.color.a);
                // Drops right in front of the eye and far drops do not show.
                if (_IsRing < 0.5) output.color.a *= (1.0 - smoothstep(4.05, 9.0, away)) * smoothstep(0.5, 1.6, away);
                output.place = input.uv * 2.0 - 1.0;
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                half away = length(input.place), ring = smoothstep(0.55, 0.85, away) * (1.0 - smoothstep(0.9, 1.0, away));
                // Thin out towards both ends.
                half2 ends = 1.0 - input.place * input.place;
                half streak = ends.x * ends.y;
                return half4(input.color.rgb, input.color.a * (_IsRing < 0.5 ? streak : ring));
            }
            ENDHLSL
        }
    }
}
