// A soft dark spot below each vehicle, so that it stands on the ground in every weather. VehicleLights places it.
// Keep in step with BlobShadows in src/vehicles.js of the phone preview.
Shader "Panwadi/Vehicle Shadow"
{
    Properties
    {
        // Different for each vehicle, from 0 to 1. Only the first number counts.
        [HideInInspector] _Strength("Strength", Vector) = (1, 0, 0, 0)
    }

    SubShader
    {
        // Before all other things that one can see through.
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Transparent" "Queue" = "Transparent-20" "IgnoreProjector" = "True" }
        Blend Zero OneMinusSrcAlpha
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

            #define DARKNESS 0.62
            // Metres over which it gets lighter towards its edge.
            #define SOFTNESS 0.5
            // Closer to the eye than the road by this share of the distance, so that no bump of the road cuts into it. Its place in the picture stays the same.
            #define CLOSER 0.01

            UNITY_INSTANCING_BUFFER_START(PerVehicle)
                UNITY_DEFINE_INSTANCED_PROP(float4, _Strength)
            UNITY_INSTANCING_BUFFER_END(PerVehicle)

            struct Attributes
            {
                // From -1 to 1 in both directions.
                float3 positionOS : POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 place : TEXCOORD0;
                // The soft edge as a share of half the width and of half the length.
                float2 edge : TEXCOORD1;
                float strength : TEXCOORD2;
            };

            Varyings Vertex(Attributes input)
            {
                UNITY_SETUP_INSTANCE_ID(input);

                float3 seen = TransformWorldToView(TransformObjectToWorld(input.positionOS));
                Varyings output;
                output.positionCS = TransformWViewToHClip(seen * (1.0 - CLOSER));
                output.place = input.positionOS.xz;
                output.edge = SOFTNESS / float2(length(GetObjectToWorldMatrix()._m00_m10_m20), length(GetObjectToWorldMatrix()._m02_m12_m22));
                // The haze hides it like everything else, by linear fog as DayCycle sets it.
                output.strength = UNITY_ACCESS_INSTANCED_PROP(PerVehicle, _Strength).x * saturate(-seen.z * unity_FogParams.z + unity_FogParams.w);
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                float2 inside = smoothstep(0.0, input.edge, 1.0 - abs(input.place));
                // The preview darkens colours as they are on the screen, not linear light.
                half left = 1.0 - DARKNESS * input.strength * inside.x * inside.y;
                return half4(0.0, 0.0, 0.0, 1.0 - FastSRGBToLinear(left));
            }
            ENDHLSL
        }
    }
}
