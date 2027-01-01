using System;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace Panwadi.EditorTools
{
    /// <summary>Creates the game's scenes. A scene that already exists is never touched.</summary>
    static class SceneBuilder
    {
        const string CameraSettingsPath = "Assets/Settings/ThirdPersonCameraSettings.asset";
        const string DaylightPath = "Assets/Settings/daylight.json";
        const string BirdsPath = "Assets/Models/Village/birds.json";
        const string VehicleFolder = "Assets/Models/Vehicles";
        const string PeopleFolder = "Assets/Models/People";

        // Everybody who can ride on a vehicle. The children are missing, because they only have movements that PeopleManager does not load yet.
        static readonly string[] Riders = { "man_jacket", "man_old", "man_shirt", "man_turban", "man_young", "woman_sari", "woman_suit" };

        static readonly string MenuScene = ScenePath("MainMenu", SceneFlow.MainMenu);
        static readonly string VillageScene = ScenePath("Panwadi", SceneFlow.Village);

        public static void BuildAll()
        {
            Create(MenuScene, BuildMainMenu);
            // Empty until phase 6, and therefore not part of the build yet.
            Create(ScenePath("Flight", SceneFlow.Flight), BuildEmptyStage);
            Create(ScenePath("Airport", SceneFlow.Airport), BuildEmptyStage);
            Create(ScenePath("CarJourney", SceneFlow.CarJourney), BuildEmptyStage);
            Create(VillageScene, BuildVillage);

            EditorBuildSettings.scenes = new[]
            {
                new EditorBuildSettingsScene(MenuScene, true),
                new EditorBuildSettingsScene(VillageScene, true)
            };
            EditorSceneManager.OpenScene(VillageScene);
        }

        static string ScenePath(string folder, string name) => $"Assets/Scenes/{folder}/{name}.unity";

        static void Create(string path, Action build)
        {
            if (EditorAssets.Exists(path)) return;

            EditorAssets.EnsureFolder(System.IO.Path.GetDirectoryName(path));
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            build();
            if (!EditorSceneManager.SaveScene(scene, path)) throw new InvalidOperationException($"Unity could not save the scene {path}.");
        }

        static void BuildMainMenu()
        {
            Camera camera = CreateCamera();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = UiFactory.Dark;
            camera.cullingMask = 0;
            UiFactory.CreateEventSystem();

            GameObject canvas = UiFactory.CreateCanvas("MainMenuCanvas");
            RectTransform area = UiFactory.CreateRect("SafeArea", canvas.transform).Fill();
            area.gameObject.AddComponent<SafeAreaFitter>();

            var centre = new Vector2(0.5f, 0.5f);
            UiFactory.CreateText("Title", area, "PANWADI", 190, Color.white, FontStyle.Bold).rectTransform.Place(centre, new Vector2(0f, 270f), new Vector2(1600f, 220f));
            UiFactory.CreateText("Subtitle", area, "THE HOMECOMING", 64, UiFactory.Accent, FontStyle.Bold).rectTransform.Place(centre, new Vector2(0f, 130f), new Vector2(1600f, 90f));
            UiFactory.CreateText("Place", area, "Shajapur, Madhya Pradesh, India", 38, UiFactory.SoftWhite).rectTransform.Place(centre, new Vector2(0f, 55f), new Vector2(1600f, 60f));

            Button play = UiFactory.CreateButton("PlayButton", area, "Explore the village", UiFactory.Accent);
            ((RectTransform)play.transform).Place(centre, new Vector2(0f, -100f), new Vector2(620f, 130f));
            Button quit = UiFactory.CreateButton("QuitButton", area, "Quit", UiFactory.Quiet);
            ((RectTransform)quit.transform).Place(centre, new Vector2(0f, -260f), new Vector2(620f, 110f));

            var map = EditorAssets.Load<MapDefinition>(MapPrefabBuilder.DefinitionPath);
            Text attribution = UiFactory.CreateSmallPrint(area, 0f, 12f, map.attribution);

            EditorAssets.SetReferences(canvas.AddComponent<MainMenuController>(), ("playButton", play), ("quitButton", quit), ("map", map), ("attributionLabel", attribution));
        }

        static void BuildEmptyStage()
        {
            CreateCamera();
            CreateSun();
        }

        static void BuildVillage()
        {
            var village = (GameObject)PrefabUtility.InstantiatePrefab(EditorAssets.Load<GameObject>(MapPrefabBuilder.PrefabPath));
            var player = (GameObject)PrefabUtility.InstantiatePrefab(EditorAssets.Load<GameObject>(PlayerPrefabBuilder.PrefabPath));
            var hud = (GameObject)PrefabUtility.InstantiatePrefab(EditorAssets.Load<GameObject>(HudPrefabBuilder.PrefabPath));
            UiFactory.CreateEventSystem();

            Camera camera = CreateCamera();
            DayCycle day = CreateDaylight(camera.transform, out WeatherController weather);
            var map = new GameObject("MapManager").AddComponent<MapManager>();
            var controller = player.GetComponent<PlayerController>();
            var input = hud.GetComponent<MobileInputManager>();
            var follow = camera.gameObject.AddComponent<ThirdPersonCameraController>();
            var arrival = new GameObject("VillageArrival").AddComponent<VillageArrival>();
            var birds = new GameObject("Birds").AddComponent<BirdManager>();
            VehicleManager vehicles = CreateTraffic(village.transform, controller, camera, day, weather);
            AudioManager sounds = SoundBuilder.Create(village, controller, camera.transform, day, weather, vehicles);

            EditorAssets.SetReferences(map, ("definition", EditorAssets.Load<MapDefinition>(MapPrefabBuilder.DefinitionPath)));
            EditorAssets.SetReferences(controller, ("input", input), ("cameraTransform", camera.transform));
            EditorAssets.SetReferences(follow, ("settings", EditorAssets.LoadOrCreate<ThirdPersonCameraSettings>(CameraSettingsPath)), ("input", input), ("target", player.transform));
            EditorAssets.SetReferences(hud.GetComponent<UIManager>(), ("map", map), ("player", player.transform), ("cameraTransform", camera.transform), ("day", day), ("weather", weather), ("sounds", sounds));
            EditorAssets.SetReferences(village.GetComponentInChildren<NightLights>(), ("day", day), ("viewer", camera.transform), ("glowMaterial", ArtAssets.LampGlow));
            EditorAssets.SetReferences(birds, ("player", player.transform), ("day", day), ("weather", weather), ("ground", village.GetComponentInChildren<Terrain>()),
                ("perches", village.GetComponent<BirdPerches>()), ("shapes", EditorAssets.Load<TextAsset>(BirdsPath)), ("material", ArtAssets.Bird));
            EditorAssets.SetReferences(arrival, ("map", map), ("player", controller), ("followCamera", follow),
                ("titleCard", hud.transform.Find(HudPrefabBuilder.TitleCardPath).GetComponent<CanvasGroup>()));

            // Show the arrival view while editing too, instead of the empty map origin.
            map.GetArrivalPoint(out Vector3 position, out float heading);
            player.transform.SetPositionAndRotation(position, Quaternion.Euler(0f, heading, 0f));
            camera.transform.SetPositionAndRotation(position + Quaternion.Euler(0f, heading, 0f) * new Vector3(0.35f, 2.2f, -3.5f), Quaternion.Euler(12f, heading, 0f));
        }

        /// <summary>All vehicles, and the people who ride on them.</summary>
        static VehicleManager CreateTraffic(Transform village, PlayerController player, Camera camera, DayCycle day, WeatherController weather)
        {
            var people = new GameObject("People").AddComponent<PeopleManager>();
            people.SetUp(Array.ConvertAll(Riders, name => EditorAssets.Load<TextAsset>($"{PeopleFolder}/{name}.bytes")), Array.ConvertAll(Riders, name => EditorAssets.Load<Texture2D>($"{ArtAssets.PeopleTextures}/{name}.png")));
            EditorAssets.SetReferences(people, ("movements", EditorAssets.Load<TextAsset>($"{PeopleFolder}/movements.bytes")), ("material", ArtAssets.Person), ("viewer", camera.transform));

            // In the order of their names. Which model a vehicle gets depends on the order.
            TextAsset[] models = AssetDatabase.FindAssets("t:TextAsset", new[] { VehicleFolder }).Select(AssetDatabase.GUIDToAssetPath).OrderBy(path => path, StringComparer.Ordinal).Select(EditorAssets.Load<TextAsset>).ToArray();
            var vehicles = new GameObject("Vehicles").AddComponent<VehicleManager>();
            vehicles.SetUp(models);
            EditorAssets.SetReferences(vehicles, ("plan", EditorAssets.Load<TrafficPlan>(TrafficPlanBuilder.PlanPath)), ("player", player), ("day", day),
                ("ground", village.GetComponentInChildren<Terrain>()), ("roads", village.Find("Roads")), ("railway", village.Find("Railway")));

            var drawing = vehicles.gameObject.AddComponent<VehicleRenderer>();
            drawing.SetUp(Array.ConvertAll(models, model => EditorAssets.Load<Texture2D>($"{ArtAssets.VehicleTextures}/{model.name}.png")));
            EditorAssets.SetReferences(drawing, ("vehicles", vehicles), ("people", people), ("day", day), ("weather", weather), ("viewer", camera),
                ("paintMaterial", ArtAssets.Vehicle), ("shadowMaterial", ArtAssets.VehicleShadow), ("beamMaterial", ArtAssets.HeadlightBeam), ("lampMaterial", ArtAssets.VehicleLamp));
            return vehicles;
        }

        static Camera CreateCamera()
        {
            var host = new GameObject("Main Camera", typeof(Camera), typeof(AudioListener)) { tag = "MainCamera" };
            var camera = host.GetComponent<Camera>();
            camera.fieldOfView = 60f;
            // On a wide phone its corners must still fit into the ball that ThirdPersonCameraController keeps clear of walls.
            camera.nearClipPlane = 0.1f;
            camera.farClipPlane = 900f;
            return camera;
        }

        /// <summary>Day and night, weather and rain. The scene is saved as it looks when the game starts.</summary>
        static DayCycle CreateDaylight(Transform viewer, out WeatherController weather)
        {
            Light sun = CreateSun();
            weather = new GameObject("Weather").AddComponent<WeatherController>();
            RainBuilder.Create(weather, viewer);

            Material sky = ArtAssets.Sky;
            var day = new GameObject("DayCycle").AddComponent<DayCycle>();
            EditorAssets.SetReferences(day, ("table", EditorAssets.Load<TextAsset>(DaylightPath)), ("sun", sun), ("sky", sky), ("weather", weather));
            day.ShowStart();
            EditorUtility.SetDirty(sky);
            return day;
        }

        /// <summary>Late afternoon in winter, with haze that hides the far edge of the map.</summary>
        static Light CreateSun()
        {
            var sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1f, 0.93f, 0.8f);
            sun.intensity = 1.4f;
            sun.shadows = LightShadows.Soft;
            sun.gameObject.AddComponent<UniversalAdditionalLightData>().softShadowQuality = SoftShadowQuality.Low;
            sun.transform.rotation = Quaternion.Euler(34f, 50f, 0f);

            RenderSettings.skybox = ArtAssets.Sky;
            RenderSettings.sun = sun;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            // The bright dry ground throws warm light back onto walls in the shade.
            RenderSettings.ambientSkyColor = new Color(0.6f, 0.635f, 0.68f);
            RenderSettings.ambientEquatorColor = new Color(0.585f, 0.575f, 0.555f);
            RenderSettings.ambientGroundColor = new Color(0.557f, 0.514f, 0.427f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = new Color(0.78f, 0.79f, 0.77f);
            RenderSettings.fogStartDistance = 150f;
            RenderSettings.fogEndDistance = 850f;
            return sun;
        }
    }
}
