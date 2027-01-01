using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>The "Panwadi" menu in the Unity editor.</summary>
    public static class PanwadiMenu
    {
        const string ApkPath = "Builds/Panwadi.apk";

        /// <summary>
        /// Safe to run again: it only creates what is missing, except for the generated map, which is always rebuilt.
        /// Can also run from the command line with -executeMethod Panwadi.EditorTools.PanwadiMenu.SetUpProject
        /// </summary>
        [MenuItem("Panwadi/Set Up Project", priority = 0)]
        public static void SetUpProject()
        {
            if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;

            ProjectConfigurator.ConfigurePlayer();
            ProjectConfigurator.ConfigureRendering();
            ArtAssets.ConfigureTextures();
            SoundAssets.ConfigureRecordings();

            // The builders assemble prefabs in the open scene, so work in an empty one.
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            RebuildMap();
            PlayerPrefabBuilder.Build();
            HudPrefabBuilder.Build();
            SceneBuilder.BuildAll();
            // Also writes the project settings file, which the next step edits.
            AssetDatabase.SaveAssets();

            bool restart = ProjectConfigurator.EnableInputSystem();
            AssetDatabase.SaveAssets();
            Debug.Log("Panwadi set-up finished. Press Play to walk around the village.");
            if (Application.isBatchMode) return;

            if (!restart)
            {
                EditorUtility.DisplayDialog("Panwadi", "Set-up finished. Press Play to walk around the village.", "OK");
            }
            else if (EditorUtility.DisplayDialog("Panwadi", "Set-up finished. Unity must restart once so the touch controls work.", "Restart now", "Later"))
            {
                EditorApplication.OpenProject(Directory.GetCurrentDirectory());
            }
        }

        /// <summary>Run after "node Tools/map/build-map.mjs" to bring new map data into the game.</summary>
        [MenuItem("Panwadi/Rebuild Map From Data", priority = 1)]
        public static void RebuildMap()
        {
            MapPrefabBuilder.Build();
            TrafficPlanBuilder.Build();
        }

        [MenuItem("Panwadi/Build Android APK", priority = 20)]
        public static void BuildApk()
        {
            if (!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Android, BuildTarget.Android))
            {
                Report("Android Build Support is not installed. Add it in Unity Hub under Installs > Add modules.");
                return;
            }

            Directory.CreateDirectory(Path.GetDirectoryName(ApkPath));
            EditorUserBuildSettings.buildAppBundle = false;
            BuildReport report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = EditorBuildSettings.scenes.Where(scene => scene.enabled).Select(scene => scene.path).ToArray(),
                locationPathName = ApkPath,
                targetGroup = BuildTargetGroup.Android,
                target = BuildTarget.Android,
                options = BuildOptions.Development
            });

            Report(report.summary.result == BuildResult.Succeeded
                ? $"APK ready: {Path.GetFullPath(ApkPath)} ({report.summary.totalSize / 1048576} MB)"
                : $"The build did not succeed ({report.summary.result}, {report.summary.totalErrors} errors). See the Console window.");
        }

        static void Report(string message)
        {
            Debug.Log(message);
            if (!Application.isBatchMode) EditorUtility.DisplayDialog("Panwadi", message, "OK");
        }
    }
}
