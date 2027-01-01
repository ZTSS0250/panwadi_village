// People. Crowd draws everybody of one figure in one go, and the vertex stage puts their bodies into the postures they have at the moment.
Shader "Panwadi/Person"
{
    Properties
    {
        // Different for each figure.
        [HideInInspector] [NoScaleOffset] _Picture("Picture", 2D) = "white" {}
        [HideInInspector] [NoScaleOffset] _Postures("Postures", 2D) = "black" {}
        // Different for each person: two rows of the postures and how far it is from the first to the second, and the colours of two garments as linear light.
        [HideInInspector] _Moment("Moment", Vector) = (0, 0, 0, 0)
        [HideInInspector] _First("First garment", Vector) = (1, 1, 1, 1)
        [HideInInspector] _Second("Second garment", Vector) = (1, 1, 1, 1)
    }

    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Opaque" "Queue" = "Geometry" }

        HLSLINCLUDE
        #pragma target 3.5
        #pragma multi_compile_instancing
        #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        UNITY_INSTANCING_BUFFER_START(UnityPerMaterial)
            UNITY_DEFINE_INSTANCED_PROP(float4, _Moment)
            UNITY_DEFINE_INSTANCED_PROP(half4, _First)
            UNITY_DEFINE_INSTANCED_PROP(half4, _Second)
        UNITY_INSTANCING_BUFFER_END(UnityPerMaterial)

        TEXTURE2D_FLOAT(_Postures);

        // See FigureShapes.cs.
        struct Attributes
        {
            float3 positionOS : POSITION;
            float3 normalOS : NORMAL;
            float2 uv : TEXCOORD0;
            // Whether it is cloth, and how much of the sky it sees.
            half4 look : TEXCOORD1;
            // The bones that move it, and how much each of them does. Whichever does most comes first.
            float4 bones : TEXCOORD2;
            float4 shares : TEXCOORD3;
            UNITY_VERTEX_INPUT_INSTANCE_ID
        };

        // One row of the matrix of a bone.
        float4 MatrixRow(int x, float3 moment)
        {
            float4 numbers = LOAD_TEXTURE2D(_Postures, int2(x, int(moment.x + 0.5)));
            // Whoever holds a posture needs no second picture.
            if (moment.z > 0.0) numbers = lerp(numbers, LOAD_TEXTURE2D(_Postures, int2(x, int(moment.y + 0.5))), moment.z);
            return numbers;
        }

        void TakePosture(inout Attributes input)
        {
            float3 moment = UNITY_ACCESS_INSTANCED_PROP(UnityPerMaterial, _Moment).xyz;
            float4 bones = input.bones * 255.0 + 0.5, shares = input.shares, across = 0.0, up = 0.0, ahead = 0.0;
            for (int i = 0; i < 4 && shares.x > 0.0; i++)
            {
                int x = int(bones.x) * 3;
                across += shares.x * MatrixRow(x, moment);
                up += shares.x * MatrixRow(x + 1, moment);
                ahead += shares.x * MatrixRow(x + 2, moment);
                bones = bones.yzwx;
                shares = shares.yzwx;
            }

            float4 position = float4(input.positionOS, 1.0);
            float3 normal = input.normalOS;
            input.positionOS = float3(dot(across, position), dot(up, position), dot(ahead, position));
            input.normalOS = float3(dot(across.xyz, normal), dot(up.xyz, normal), dot(ahead.xyz, normal));
        }
        ENDHLSL

        Pass
        {
            Name "Person"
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
                // The colours of the garments. Then whether it is cloth, and how much of the sky it sees.
                half4 first : TEXCOORD3;
                half4 second : TEXCOORD4;
                // Light of the lamps, and the haze.
                half4 lampsAndFog : TEXCOORD5;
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
                UNITY_SETUP_INSTANCE_ID(input);
                TakePosture(input);

                Varyings output;
                output.positionWS = TransformObjectToWorld(input.positionOS);
                output.positionCS = TransformWorldToHClip(output.positionWS);
                output.normalWS = TransformObjectToWorldNormal(input.normalOS);
                output.uv = input.uv;
                output.first = half4(UNITY_ACCESS_INSTANCED_PROP(UnityPerMaterial, _First).rgb, input.look.x);
                output.second = half4(UNITY_ACCESS_INSTANCED_PROP(UnityPerMaterial, _Second).rgb, input.look.z);
                output.lampsAndFog = half4(LightOfLamps(output.positionWS, output.normalWS), ComputeFogFactor(output.positionCS.z));
                return output;
            }

            half4 Fragment(Varyings input) : SV_Target
            {
                // Cloth has no colour in the picture: red is how bright the first garment is, green the second, blue what stays white.
                // Cloth of usual brightness is stored at half of the light.
                half3 seen = SAMPLE_TEXTURE2D(_Picture, sampler_Picture, input.uv).rgb;
                half3 cloth = min(1.0, 2.0 * (seen.r * input.first.rgb + seen.g * input.second.rgb + seen.b * 0.86));
                half3 color = lerp(seen, cloth, step(0.5, input.first.a)) * lerp(0.42, 1.0, input.second.a);

                half3 normal = normalize(input.normalWS);
                Light sun = GetMainLight(TransformWorldToShadowCoord(input.positionWS), input.positionWS, half4(1.0, 1.0, 1.0, 1.0));
                half3 light = sun.color * (sun.shadowAttenuation * saturate(dot(normal, sun.direction))) + max(0.0, SampleSH(normal)) + input.lampsAndFog.rgb;
                return half4(MixFog(color * light, input.lampsAndFog.a), 1.0);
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
                UNITY_SETUP_INSTANCE_ID(input);
                TakePosture(input);

                // Moved a little away from the sun, but not inwards as usual: arms and legs are only one or two pixels thick in the shadow map and would get lost.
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
