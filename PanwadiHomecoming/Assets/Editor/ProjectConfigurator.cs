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
            PlayerSettings.bundleVersion = "0.7";
            // Android installs a new version over an old one only if this number has not become smaller.
            PlayerSettings.Android.bundleVersionCode = 7;
            PlayerSettings.colorSpace = ColorSpace.Linear;

            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToLandscapeLeft = true;
            PlayerSettings.allowedAutorotateToLandscapeRight = true;
            PlayerSettings.allowedAutorotateToPortrait = false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            // Otherwise the picture does not turn to the other side on a phone that is told not to turn it.
            PlayerSettings.Android.autoRotationBehavior = AndroidAutoRotationBehavior.Sensor;

            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, "com.panwadi.homecoming");
            // 64-bit builds need IL2CPP, and current phones and the Play Store need 64-bit.
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel26;
            PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevelAuto;
            // Otherwise the phone works out the shapes of all roads and houses for the physics each time the village opens.
            PlayerSettings.bakeCollisionMeshes = true;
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
                // One dot is about 6 cm wide on the ground. Arms and wheels would get lost between larger ones.
                pipeline.mainLightShadowmapResolution = 2048;
                pipeline.shadowDistance = 45f;
                pipeline.shadowCascadeCount = 1;
                // The ground is one large object that all these lamps shine on.
                pipeline.maxAdditionalLightsCount = NightLights.LightCount;
                // Soft shadows can be switched on only like this. SceneBuilder asks the sun for the same quality, because Unity looks at both.
                var hidden = new SerializedObject(pipeline);
                hidden.FindProperty("m_SoftShadowsSupported").boolValue = true;
                hidden.FindProperty("m_SoftShadowQuality").intValue = (int)SoftShadowQuality.Low;
                hidden.ApplyModifiedPropertiesWithoutUndo();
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
