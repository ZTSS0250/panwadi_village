// Birds. BirdManager draws all birds of one kind in one go, and the vertex stage bends their wings.
// Colours come with the mesh, as linear light.
Shader "Panwadi/Bird"
{
    Properties
    {
        // Different for each bird: where the wings are in their beat and how far they swing, both in radians, and how much they are folded, 0 to 1.
        [HideInInspector] _Pose("Pose", Vector) = (0, 0, 0, 0)
    }

    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Opaque" "Queue" = "Geometry" }

        Pass
        {
            Name "Bird"
            Tags { "LightMode" = "UniversalForward" }

            // Wings are as thin as paper and seen from above and from below.
            Cull Off

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vertex
            #pragma fragment Fragment
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            UNITY_INSTANCING_BUFFER_START(UnityPerMaterial)
                UNITY_DEFINE_INSTANCED_PROP(float4, _Pose)
            UNITY_INSTANCING_BUFFER_END(UnityPerMaterial)

            struct Attributes
            {
                float3 positionOS : POSITION;
                float3 normalOS : NORMAL;
                half4 color : COLOR;
                // Distance from the shoulder, negative on the left and 0 for everything that is not a wing.
                // Then where the shoulder is, across and up, and how far from it the wing bends. See BirdShapes.cs.
                float4 wing : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                half3 color : COLOR;
                half3 normalWS : TEXCOORD0;
                half fog : TEXCOORD1;
            };

            void BendWing(float4 wing, float3 pose, inout float3 position, inout float3 normal)
            {
                if (wing.x == 0.0) return;

                float side = sign(wing.x), along = abs(wing.x), inner = min(along, wing.w), outer = along - inner;
                float angle = pose.y * (sin(pose.x) + 0.15), bent = angle + pose.y * 0.75 * sin(pose.x - 0.9);
                float3 spread = float3(
                    side * (wing.y + inner * cos(angle) + outer * cos(bent)),
                    wing.z + inner * sin(angle) + outer * sin(bent),
                    position.z);
                float3 folded = float3(
                    side * (wing.y * 1.12 + 0.004 - along * 0.12),
                    wing.z * 0.88 + position.z * 0.4,
                    position.z * 0.35 - along * 0.55);
                position = lerp(spread, folded, pose.z);
                // A folded wing lies with its upper side against the body.
                normal = lerp(normal, float3(-0.96 * side, -0.18, 0.21), pose.z);
            }

            Varyings Vertex(Attributes input)
            {
                UNITY_SETUP_INSTANCE_ID(input);
                BendWing(input.wing, UNITY_ACCESS_INSTANCED_PROP(UnityPerMaterial, _Pose).xyz, input.positionOS, input.normalOS);

                Varyings output;
                output.positionCS = TransformObjectToHClip(input.positionOS);
                output.color = input.color.rgb;
                output.normalWS = TransformObjectToWorldNormal(input.normalOS);
                output.fog = ComputeFogFactor(output.positionCS.z);
                return output;
            }

            half4 Fragment(Varyings input, FRONT_FACE_TYPE side : FRONT_FACE_SEMANTIC) : SV_Target
            {
                half3 normal = normalize(input.normalWS) * IS_FRONT_VFACE(side, 1.0, -1.0);
                Light sun = GetMainLight();
                half3 light = sun.color * saturate(dot(normal, sun.direction)) + max(0.0, SampleSH(normal));
                return half4(MixFog(input.color * light, input.fog), 1.0);
            }
            ENDHLSL
        }
    }
}
