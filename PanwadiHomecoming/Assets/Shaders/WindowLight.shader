// Light of the rooms behind the windows. It is added to the painted windows, a little in front of the walls.
// Keep in step with windowMaterial in src/lamps.js of the phone preview.
Shader "Panwadi/Window Light"
{
    Properties
    {
        [NoScaleOffset] _Picture ("Picture of the light", 2D) = "black" {}
        _Strength ("Strength", Range(0, 1)) = 0.85
    }

    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent" "IgnoreProjector" = "True" "RenderPipeline" = "UniversalPipeline" }
        Blend One One
        ZWrite Off
        // Far away, the few centimetres in front of the wall are too little for the depth buffer.
        Offset -1, -1

        Pass
        {
            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/ShaderLibrary/Color.hlsl"

            TEXTURE2D(_Picture);
            SAMPLER(sampler_Picture);

            CBUFFER_START(UnityPerMaterial)
                float _Strength;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float2 uv : TEXCOORD0;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv : TEXCOORD0;
                half share : TEXCOORD1;
            };

            Varyings Vertex(Attributes input)
            {
                float3 positionVS = TransformWorldToView(TransformObjectToWorld(input.positionOS.xyz));
                Varyings output;
                output.positionCS = TransformWViewToHClip(positionVS);
                output.uv = input.uv;
                // Linear fog, as DayCycle sets it. Asking for it by keyword would only make more variants.
                output.share = _Strength * saturate(-positionVS.z * unity_FogParams.z + unity_FogParams.w);
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                // The preview adds this to colours as they are on the screen, not to linear light.
                half3 onScreen = SAMPLE_TEXTURE2D(_Picture, sampler_Picture, input.uv).rgb * input.share;
                return half4(FastSRGBToLinear(onScreen), 0.0);
            }
            ENDHLSL
        }
    }
}
