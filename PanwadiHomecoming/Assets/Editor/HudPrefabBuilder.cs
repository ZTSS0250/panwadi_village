using UnityEngine;
using UnityEngine.UI;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// Builds the exploration HUD: joystick, camera area, action buttons, clock, pause menu and welcome title.
    /// Laid out like src/index.html of the phone preview.
    /// </summary>
    static class HudPrefabBuilder
    {
        public const string PrefabPath = "Assets/Prefabs/UI/ExplorationHud.prefab";
        public const string TitleCardPath = "TitleCard";

        static readonly Vector2 Centre = new Vector2(0.5f, 0.5f);
        static readonly Vector2 BottomRight = new Vector2(1f, 0f);
        static readonly Vector2 TopLeft = new Vector2(0f, 1f);
        static readonly Vector2 TopRight = new Vector2(1f, 1f);

        public static void Build()
        {
            if (EditorAssets.Exists(PrefabPath)) return;

            GameObject hud = UiFactory.CreateCanvas("ExplorationHud");
            RectTransform safeArea = UiFactory.CreateRect("SafeArea", hud.transform).Fill();
            safeArea.gameObject.AddComponent<SafeAreaFitter>();

            RectTransform controls = UiFactory.CreateRect("TouchControls", safeArea).Fill();
            // Drawn first, so the buttons on top of it receive their own touches.
            Image lookImage = UiFactory.CreateImage("LookArea", controls, null, Color.clear, true);
            lookImage.rectTransform.Fill(0.42f, 0f, 1f, 1f);
            var lookArea = lookImage.gameObject.AddComponent<TouchLookArea>();

            VirtualJoystick joystick = CreateJoystick(controls);
            TouchButton run = UiFactory.CreateTouchButton("RunButton", controls, "run", BottomRight, new Vector2(-170f, 380f), 170f);
            TouchButton jump = UiFactory.CreateTouchButton("JumpButton", controls, "jump", BottomRight, new Vector2(-330f, 180f), 170f);

            Image pauseImage = UiFactory.CreateImage("PauseButton", controls, ArtAssets.Icon("circle"), new Color(0f, 0f, 0f, 0.35f), true);
            pauseImage.rectTransform.Place(TopRight, new Vector2(-90f, -90f), new Vector2(110f, 110f));
            UiFactory.CreateImage("Icon", pauseImage.transform, ArtAssets.Icon("pause"), UiFactory.SoftWhite, false).rectTransform.Fill(0.12f, 0.12f, 0.88f, 0.88f);
            var pauseButton = pauseImage.gameObject.AddComponent<Button>();

            Text clock = CreateClock(controls);
            CreateTitleCard(hud.transform);
            GameObject pausePanel = CreatePausePanel(hud.transform, out Button resume, out Button mainMenu, out Slider sensitivity, out Button time, out Button weather, out Button sound, out Text location, out Button streetView, out Button satellite, out Text attribution);

            var input = hud.AddComponent<MobileInputManager>();
            EditorAssets.SetReferences(input, ("joystick", joystick), ("lookArea", lookArea), ("runButton", run), ("jumpButton", jump));

            EditorAssets.SetReferences(hud.AddComponent<UIManager>(),
                ("input", input), ("touchControls", controls.gameObject), ("pausePanel", pausePanel), ("pauseButton", pauseButton),
                ("resumeButton", resume), ("mainMenuButton", mainMenu), ("sensitivitySlider", sensitivity), ("timeButton", time), ("weatherButton", weather), ("soundButton", sound),
                ("clockLabel", clock), ("locationLabel", location), ("streetViewButton", streetView), ("satelliteButton", satellite), ("attributionLabel", attribution));

            pausePanel.SetActive(false);
            EditorAssets.SaveAsPrefab(hud, PrefabPath);
        }

        static VirtualJoystick CreateJoystick(Transform parent)
        {
            const float size = 320f;
            Image zone = UiFactory.CreateImage("JoystickZone", parent, null, Color.clear, true);
            zone.rectTransform.Fill(0f, 0f, 0.42f, 0.8f);

            Image background = UiFactory.CreateImage("Background", zone.transform, ArtAssets.Icon("circle"), new Color(0f, 0f, 0f, 0.28f), false);
            background.rectTransform.Place(Vector2.zero, new Vector2(300f, 270f), new Vector2(size, size));
            UiFactory.CreateImage("Ring", background.transform, ArtAssets.Icon("ring"), new Color(1f, 1f, 1f, 0.6f), false).rectTransform.Fill();
            Image handle = UiFactory.CreateImage("Handle", background.transform, ArtAssets.Icon("circle"), new Color(1f, 1f, 1f, 0.75f), false);
            handle.rectTransform.Place(Centre, Vector2.zero, new Vector2(size * 0.42f, size * 0.42f));

            var joystick = zone.gameObject.AddComponent<VirtualJoystick>();
            EditorAssets.SetReferences(joystick, ("background", background.rectTransform), ("handle", handle.rectTransform));
            return joystick;
        }

        static Text CreateClock(Transform parent)
        {
            Text clock = UiFactory.CreateText("Clock", parent, string.Empty, 28, new Color(1f, 1f, 1f, 0.6f));
            clock.rectTransform.Place(TopLeft, new Vector2(190f, -48f), new Vector2(300f, 40f));
            clock.alignment = TextAnchor.MiddleLeft;
            // Readable in front of a bright sky too.
            var shadow = clock.gameObject.AddComponent<Shadow>();
            shadow.effectColor = Color.black;
            shadow.effectDistance = new Vector2(2f, -2f);
            return clock;
        }

        static void CreateTitleCard(Transform parent)
        {
            // Dims the view behind the title, so the words stay readable over anything.
            RectTransform card = UiFactory.CreateImage(TitleCardPath, parent, null, new Color(0f, 0f, 0f, 0.55f), false).rectTransform.Fill();
            var group = card.gameObject.AddComponent<CanvasGroup>();
            group.blocksRaycasts = false;
            group.interactable = false;

            Text title = UiFactory.CreateText("Title", card, "Welcome Home \u2014 Panwadi", 92, Color.white, FontStyle.Bold);
            title.rectTransform.Fill(0f, 0.42f, 1f, 0.62f);
            var shadow = title.gameObject.AddComponent<Shadow>();
            shadow.effectColor = new Color(0f, 0f, 0f, 0.7f);
            shadow.effectDistance = new Vector2(4f, -4f);
            card.gameObject.SetActive(false);
        }

        static GameObject CreatePausePanel(Transform parent, out Button resume, out Button mainMenu, out Slider sensitivity, out Button time, out Button weather, out Button sound, out Text location, out Button streetView, out Button satellite, out Text attribution)
        {
            Image panel = UiFactory.CreateImage("PausePanel", parent, null, new Color(0.05f, 0.06f, 0.08f, 0.88f), true);
            panel.rectTransform.Fill();

            UiFactory.CreateText("Heading", panel.transform, "Paused", 64, Color.white, FontStyle.Bold).rectTransform.Place(Centre, new Vector2(0f, 452f), new Vector2(900f, 80f));

            resume = UiFactory.CreateButton("ResumeButton", panel.transform, "Resume", UiFactory.Accent);
            ((RectTransform)resume.transform).Place(Centre, new Vector2(-192f, 345f), new Vector2(520f, 120f));
            mainMenu = UiFactory.CreateButton("MainMenuButton", panel.transform, "Main menu", UiFactory.Quiet);
            ((RectTransform)mainMenu.transform).Place(Centre, new Vector2(272f, 345f), new Vector2(360f, 120f));

            UiFactory.CreateText("SensitivityLabel", panel.transform, "Camera sensitivity", 34, UiFactory.SoftWhite).rectTransform.Place(Centre, new Vector2(0f, 248f), new Vector2(700f, 50f));
            sensitivity = UiFactory.CreateSlider("SensitivitySlider", panel.transform);
            ((RectTransform)sensitivity.transform).Place(Centre, new Vector2(0f, 192f), new Vector2(620f, 50f));

            // UIManager writes on these three what has been chosen.
            time = CreateSmallButton("TimeButton", panel.transform, string.Empty, new Vector2(-334f, 86f), 340f);
            weather = CreateSmallButton("WeatherButton", panel.transform, string.Empty, new Vector2(40f, 86f), 360f);
            sound = CreateSmallButton("SoundButton", panel.transform, string.Empty, new Vector2(374f, 86f), 260f);

            location = UiFactory.CreateText("Location", panel.transform, string.Empty, 36, UiFactory.SoftWhite);
            location.rectTransform.Place(Centre, new Vector2(0f, -144f), new Vector2(1500f, 60f));
            streetView = CreateSmallButton("StreetViewButton", panel.transform, "Real place: Street View", new Vector2(-232f, -240f), 440f);
            satellite = CreateSmallButton("SatelliteButton", panel.transform, "Real place: satellite", new Vector2(232f, -240f), 440f);

            attribution = UiFactory.CreateSmallPrint(panel.transform, Centre.y, -496f, EditorAssets.Load<MapDefinition>(MapPrefabBuilder.DefinitionPath).attribution);
            return panel.gameObject;
        }

        /// <summary>One of several buttons side by side.</summary>
        static Button CreateSmallButton(string name, Transform parent, string label, Vector2 position, float width)
        {
            Button button = UiFactory.CreateButton(name, parent, label, UiFactory.Quiet, 34);
            ((RectTransform)button.transform).Place(Centre, position, new Vector2(width, 100f));
            return button;
        }
    }
}
