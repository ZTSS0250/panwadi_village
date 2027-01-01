// The light that headlights throw on the road: a strip in front of each vehicle, placed by VehicleLights.
// Keep in step with Lights in src/vehicles.js of the phone preview.
Shader "Panwadi/Headlight Beam"
{
    Properties
    {
        // Different for each vehicle, from 0 to 1. Only the first number counts.
        [HideInInspector] _Strength("Strength", Vector) = (1, 0, 0, 0)
    }

    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Transparent" "Queue" = "Transparent-10" "IgnoreProjector" = "True" }
        Blend One One
        ZWrite Off
        Offset -1, -1

        Pass
        {
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vertex
            #pragma fragment Fragment
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/ShaderLibrary/Color.hlsl"

            #define BRIGHTNESS 0.34
            // Closer to the eye than the road by this share of the distance, so that no bump of the road cuts into it. Its place in the picture stays the same.
            #define CLOSER 0.01

            UNITY_INSTANCING_BUFFER_START(PerVehicle)
                UNITY_DEFINE_INSTANCED_PROP(float4, _Strength)
            UNITY_INSTANCING_BUFFER_END(PerVehicle)

            struct Attributes
            {
                // x from -1 to 1 across the road, z from 0 at the vehicle to 1.
                float3 positionOS : POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 place : TEXCOORD0;
                float strength : TEXCOORD1;
            };

            Varyings Vertex(Attributes input)
            {
                UNITY_SETUP_INSTANCE_ID(input);

                float3 seen = TransformWorldToView(TransformObjectToWorld(input.positionOS));
                Varyings output;
                output.positionCS = TransformWViewToHClip(seen * (1.0 - CLOSER));
                output.place = input.positionOS.xz;
                // The haze hides it like everything else, by linear fog as DayCycle sets it.
                output.strength = UNITY_ACCESS_INSTANCED_PROP(PerVehicle, _Strength).x * saturate(-seen.z * unity_FogParams.z + unity_FogParams.w);
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                // It gets wider ahead, and weaker.
                float ahead = input.place.y, width = 0.35 + 0.65 * ahead;
                float light = (1.0 - smoothstep(width * 0.2, width, abs(input.place.x))) * smoothstep(0.0, 0.16, ahead) * PositivePow(saturate(1.0 - ahead), 1.4);
                // The preview adds this to colours as they are on the screen, not to linear light.
                half3 onScreen = half3(1.0, 0.9, 0.7) * half(BRIGHTNESS * input.strength * light);
                return half4(FastSRGBToLinear(onScreen), 0.0);
            }
            ENDHLSL
        }
    }
}
