using UnityEditor;
using UnityEditor.Build;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Panwadi.EditorTools
{
    /// <summary>Android player settings, the mobile render pipeline and the Input System switch.</summary>
    static class ProjectConfigurator
    {
        const string PipelinePath = "Assets/Settings/PanwadiURP.asset";
        const string RendererPath = "Assets/Settings/PanwadiURP_Renderer.asset";

        public static void ConfigurePlayer()
        {
            PlayerSettings.companyName = "Panwadi";
            // Unity uses this name in file paths, so it cannot contain the colon from the title.
            PlayerSettings.productName = "Panwadi - The Homecoming";
            PlayerSettings.colorSpace = ColorSpace.Linear;

            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToLandscapeLeft = true;
            PlayerSettings.allowedAutorotateToLandscapeRight = true;
            PlayerSettings.allowedAutorotateToPortrait = false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;

            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, "com.panwadi.homecoming");
            // 64-bit builds need IL2CPP, and current phones and the Play Store need 64-bit.
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel26;
            PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevelAuto;
        }

        /// <summary>Creates a render pipeline tuned for mid-range phones, once, and makes the project use it.</summary>
        public static void ConfigureRendering()
        {
            var pipeline = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(PipelinePath);
            if (pipeline == null)
            {
                EditorAssets.EnsureFolder("Assets/Settings");
                var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
                renderer.postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>(UniversalRenderPipelineAsset.packagePath + "/Runtime/Data/PostProcessData.asset");
                AssetDatabase.CreateAsset(renderer, RendererPath);
                ResourceReloader.ReloadAllNullIn(renderer, UniversalRenderPipelineAsset.packagePath);

                pipeline = UniversalRenderPipelineAsset.Create(renderer);
                pipeline.renderScale = 0.9f;
                pipeline.msaaSampleCount = 2;
                pipeline.supportsHDR = false;
                pipeline.supportsCameraDepthTexture = false;
                pipeline.supportsCameraOpaqueTexture = false;
                pipeline.mainLightShadowmapResolution = 1024;
                pipeline.shadowDistance = 45f;
                pipeline.shadowCascadeCount = 1;
                // The ground is one large object that all these lamps shine on.
                pipeline.maxAdditionalLightsCount = NightLights.LightCount;
                AssetDatabase.CreateAsset(pipeline, PipelinePath);
            }

            // Quality levels without their own pipeline use this one.
            GraphicsSettings.defaultRenderPipeline = pipeline;
        }

        /// <summary>Switches the project to the Input System. Returns true if the editor must restart for it to take effect.</summary>
        public static bool EnableInputSystem()
        {
            const int inputSystemOnly = 1; // "Both" is not supported on Android.
            Object[] settings = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset");
            SerializedProperty handler = settings.Length > 0 ? new SerializedObject(settings[0]).FindProperty("activeInputHandler") : null;
            if (handler == null)
            {
                // Unity has no public API for this setting, so a future version may store it elsewhere.
                Debug.LogWarning("Set Edit > Project Settings > Player > Active Input Handling to \"Input System Package (New)\" by hand. Without it the controls do not work.");
                return false;
            }

            if (handler.intValue == inputSystemOnly) return false;

            handler.intValue = inputSystemOnly;
            handler.serializedObject.ApplyModifiedPropertiesWithoutUndo();
            return true;
        }
    }
}
