// The sky: its colours from the horizon up, the sun, the moon, stars and clouds that drift with the wind.
// A port of src/sky.js of the phone preview, so keep both in step. DayCycle sets all values.
Shader "Panwadi/Village Sky"
{
    Properties
    {
        // Dots are brighter than 0.7 in three tenths of the picture, and so on. It must be imported as linear data.
        [NoScaleOffset] _Clouds ("Clouds", 2D) = "black" {}
        // These colours are linear light. Unity would convert properties of the type Color.
        _Haze ("Haze at the horizon", Vector) = (0.58, 0.57, 0.54, 1)
        _Low ("Lower sky", Vector) = (0.57, 0.62, 0.62, 1)
        _High ("Sky overhead", Vector) = (0.21, 0.38, 0.61, 1)
        _Glow ("Glow around the sun", Vector) = (1, 0.7, 0.34, 1)
        _CloudLight ("Bright side of the clouds", Vector) = (1.1, 1, 0.9, 1)
        _CloudShade ("Dark side of the clouds", Vector) = (0.36, 0.4, 0.46, 1)
        _SunAt ("Towards the sun", Vector) = (-0.6, 0.5, -0.62, 0)
        _MoonAt ("Towards the moon", Vector) = (0.6, -0.5, 0.62, 0)
        _Cover ("Share covered by clouds", Range(0, 1)) = 0.22
        _Stars ("Stars and moon", Range(0, 1)) = 0
        _Flash ("Lightning", Range(0, 1)) = 0
    }

    SubShader
    {
        Tags { "RenderType" = "Background" "Queue" = "Background" "PreviewType" = "Skybox" }
        Cull Off
        ZWrite Off

        Pass
        {
            HLSLPROGRAM
            #pragma vertex Vertex
            #pragma fragment Fragment
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            TEXTURE2D(_Clouds);
            SAMPLER(sampler_Clouds);

            CBUFFER_START(UnityPerMaterial)
                float4 _Haze;
                float4 _Low;
                float4 _High;
                float4 _Glow;
                float4 _CloudLight;
                float4 _CloudShade;
                float4 _SunAt;
                float4 _MoonAt;
                float _Cover;
                float _Stars;
                float _Flash;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 direction : TEXCOORD0;
            };

            // In the phone preview z points south.
            float3 SouthwardsZ(float3 direction)
            {
                return float3(direction.xy, -direction.z);
            }

            float Random(float3 cell)
            {
                cell = frac(cell * 0.1031);
                cell += dot(cell, cell.yzx + 33.33);
                return frac((cell.x + cell.y) * cell.z);
            }

            float CloudsAt(float2 place)
            {
                return SAMPLE_TEXTURE2D(_Clouds, sampler_Clouds, place).r;
            }

            Varyings Vertex(Attributes input)
            {
                Varyings output;
                output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
                output.direction = SouthwardsZ(input.positionOS.xyz);
                return output;
            }

            // Everything here is float: the sun and the stars are too small for the 16 bits that phones use for half.
            half4 Fragment(Varyings input) : SV_Target
            {
                float3 direction = normalize(input.direction), sunAt = SouthwardsZ(_SunAt.xyz);
                float towardsSun = saturate(dot(direction, sunAt)), up = saturate(direction.y);
                float3 color = lerp(_Haze.rgb, _Low.rgb, smoothstep(0.0, 0.12, up));
                color = lerp(color, _High.rgb, smoothstep(0.06, 0.62, up));
                // The evening sky glows on the side of the sun.
                color += _Glow.rgb * (0.3 * PositivePow(towardsSun, 5.0) * (1.0 - up) * (1.0 - smoothstep(0.0, 0.35, abs(sunAt.y))) + 0.18 * PositivePow(towardsSun, 24.0));

                // Clouds lie on a flattened dome, so they get smaller towards the horizon.
                float2 place = direction.xz / (up + 0.24) * 0.17 + _Time.y * float2(0.0011, 0.0004), sunwards = normalize(sunAt.xz + 0.0001) * 0.02;
                float large = CloudsAt(place), thick = large * 0.78 + CloudsAt(place * 3.1 + _Time.y * float2(0.0009, -0.0006)) * 0.22;
                float density = smoothstep(1.0 - _Cover, 1.22 - _Cover * 0.85, thick) * smoothstep(0.0, 0.1, direction.y);
                // Bright where the cloud gets thinner towards the sun.
                float light = saturate(0.62 + (large - CloudsAt(place + sunwards)) * 2.2 - 0.45 * density * _Cover);
                float3 cloud = lerp(_CloudShade.rgb, _CloudLight.rgb, light) + _Glow.rgb * (0.35 * PositivePow(towardsSun, 6.0) * (1.0 - density * 0.6));
                color = lerp(color, cloud, density);

                float open = 1.0 - density;
                color += _Glow.rgb * ((smoothstep(0.99955, 0.9999, towardsSun) * 2.0 + 0.55 * PositivePow(towardsSun, 900.0)) * open);

                UNITY_BRANCH
                if (_Stars > 0.0)
                {
                    // One star in some of the small cells of a grid around the camera.
                    float3 grid = direction * 90.0, cell = floor(grid), middle = 0.3 + 0.4 * float3(Random(cell), Random(cell + 7.0), Random(cell + 13.0));
                    float shown = step(0.955, Random(cell + 31.0)), away = length(frac(grid) - middle), twinkle = 0.75 + 0.25 * sin(_Time.y * 3.0 + 40.0 * Random(cell + 3.0));
                    float star = shown * (1.0 - smoothstep(0.03, 0.15, away)) * twinkle * (0.25 + 1.1 * PositivePow(Random(cell + 5.0), 3.0)) * smoothstep(0.02, 0.2, up);
                    color += float3(0.75, 0.82, 1.0) * (star * _Stars * open);

                    // Clouds serve as the spots of the moon.
                    float towardsMoon = saturate(dot(direction, SouthwardsZ(_MoonAt.xyz))), disc = smoothstep(0.99972, 0.99979, towardsMoon);
                    float3 face = float3(0.93, 0.93, 0.87) * (0.72 + 0.28 * smoothstep(0.35, 0.65, SAMPLE_TEXTURE2D_LOD(_Clouds, sampler_Clouds, direction.xy * 9.0, 2.0).r));
                    color += float3(0.3, 0.36, 0.5) * (0.28 * PositivePow(towardsMoon, 260.0) * _Stars);
                    color = lerp(color, face, disc * _Stars * (1.0 - 0.85 * density));
                }

                return half4(color + _Flash * float3(0.55, 0.6, 0.75), 1.0);
            }
            ENDHLSL
        }
    }
}
