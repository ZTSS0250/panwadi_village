// Headlights and tail lights: a bright dot with a faint ring. VehicleLights says where they are, and this shader turns them to the camera and gives them their size.
// Keep in step with Lights in src/vehicles.js of the phone preview.
Shader "Panwadi/Vehicle Lamp"
{
    Properties
    {
        // Different for each lamp: the colour as it looks on the screen, and the width of the ring in metres.
        [HideInInspector] _Glow("Glow", Vector) = (1, 1, 1, 1)
    }

    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Transparent" "Queue" = "Transparent" "IgnoreProjector" = "True" }
        Blend One One
        ZWrite Off
        Cull Off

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

            // As shares of the height of the screen: 3 and 160 of 1080 dots.
            #define SMALLEST 0.0028
            #define LARGEST 0.148
            // Metres. Closer to the eye than the skin it sits on, which would cover half of it. Its place in the picture stays the same.
            #define CLOSER 0.2
            // Metres after which the air has taken two thirds of the light.
            #define CLEAR_AIR 420.0

            UNITY_INSTANCING_BUFFER_START(PerLamp)
                UNITY_DEFINE_INSTANCED_PROP(float4, _Glow)
            UNITY_INSTANCING_BUFFER_END(PerLamp)

            struct Attributes
            {
                // x and y from -1 to 1 across the square.
                float3 positionOS : POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 place : TEXCOORD0;
                half3 color : TEXCOORD1;
            };

            Varyings Vertex(Attributes input)
            {
                UNITY_SETUP_INSTANCE_ID(input);

                float4 glow = UNITY_ACCESS_INSTANCED_PROP(PerLamp, _Glow);
                float3 middle = TransformWorldToView(TransformObjectToWorld(float3(0.0, 0.0, 0.0)));
                float away = max(0.5, -middle.z);
                // So many metres fill the height of the screen at this distance.
                float view = 2.0 * away / unity_CameraProjection._m11;
                float3 corner = middle + float3(input.positionOS.xy * (0.5 * clamp(glow.w, SMALLEST * view, LARGEST * view)), 0.0);

                Varyings output;
                output.positionCS = TransformWViewToHClip(corner * (1.0 - CLOSER / away));
                output.place = input.positionOS.xy;
                // From afar a lamp stays a small dot and gets weaker instead of smaller.
                output.color = glow.rgb * (min(1.0, glow.w / (SMALLEST * view) + 0.35) * exp(-away / CLEAR_AIR));
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                float away = length(input.place), ring = saturate(1.0 - away);
                float light = 0.95 * (1.0 - smoothstep(0.1, 0.22, away)) + 0.4 * ring * ring * ring;
                // The preview adds this to colours as they are on the screen, not to linear light.
                return half4(FastSRGBToLinear(input.color * light), 0.0);
            }
            ENDHLSL
        }
    }
}
