using UnityEditor;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace Panwadi.EditorTools
{
    /// <summary>Creates UI objects with one consistent look.</summary>
    static class UiFactory
    {
        public static readonly Color Accent = new Color(0.86f, 0.5f, 0.14f, 1f);
        public static readonly Color Quiet = new Color(0.25f, 0.29f, 0.35f, 1f);
        public static readonly Color Dark = new Color(0.07f, 0.09f, 0.12f, 1f);
        public static readonly Color SoftWhite = new Color(1f, 1f, 1f, 0.85f);

        /// <summary>Both menus say what is not real. Keep in step with src/index.html of the phone preview.</summary>
        const string Guessed = "Guessed or worked out: many lanes and which of them are paved, exact bus stop, number of floors, looks, roofs and doors of houses, temples and where they stand, traffic, power poles and lamps, platforms around trees, kinds of trees";
        const int UiLayer = 5;

        static Font Font => Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        static Sprite Rounded => AssetDatabase.GetBuiltinExtraResource<Sprite>("UI/Skin/UISprite.psd");

        /// <summary>Canvas laid out on a 1920 x 1080 reference. Matching the height keeps thumb controls the same size on wide phones.</summary>
        public static GameObject CreateCanvas(string name)
        {
            var host = new GameObject(name, typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster)) { layer = UiLayer };
            host.GetComponent<Canvas>().renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = host.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920f, 1080f);
            scaler.matchWidthOrHeight = 1f;
            return host;
        }

        public static void CreateEventSystem() => new GameObject("EventSystem", typeof(EventSystem), typeof(InputSystemUIInputModule));

        public static RectTransform CreateRect(string name, Transform parent)
        {
            var item = new GameObject(name, typeof(RectTransform)) { layer = UiLayer };
            item.transform.SetParent(parent, false);
            return (RectTransform)item.transform;
        }

        /// <summary>Fills part of the parent, given as fractions from 0 to 1.</summary>
        public static RectTransform Fill(this RectTransform rect, float left = 0f, float bottom = 0f, float right = 1f, float top = 1f)
        {
            rect.anchorMin = new Vector2(left, bottom);
            rect.anchorMax = new Vector2(right, top);
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            return rect;
        }

        /// <summary>Fixed size, with its centre placed relative to an anchor on the parent.</summary>
        public static RectTransform Place(this RectTransform rect, Vector2 anchor, Vector2 position, Vector2 size)
        {
            rect.anchorMin = anchor;
            rect.anchorMax = anchor;
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.anchoredPosition = position;
            rect.sizeDelta = size;
            return rect;
        }

        /// <summary>Nearly as wide as the parent, for texts with more lines on a narrow screen. "y" is the height of its middle above the anchor, which lies in the middle of the width.</summary>
        public static RectTransform Stretch(this RectTransform rect, float anchor, float y, float height)
        {
            const float margin = 0.02f;
            rect.anchorMin = new Vector2(margin, anchor);
            rect.anchorMax = new Vector2(1f - margin, anchor);
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.anchoredPosition = new Vector2(0f, y);
            rect.sizeDelta = new Vector2(0f, height);
            return rect;
        }

        public static Image CreateImage(string name, Transform parent, Sprite sprite, Color color, bool touchable)
        {
            var image = CreateRect(name, parent).gameObject.AddComponent<Image>();
            image.sprite = sprite;
            image.color = color;
            image.raycastTarget = touchable;
            return image;
        }

        public static Text CreateText(string name, Transform parent, string content, int size, Color color, FontStyle style = FontStyle.Normal)
        {
            var text = CreateRect(name, parent).gameObject.AddComponent<Text>();
            text.font = Font;
            text.text = content;
            text.fontSize = size;
            text.fontStyle = style;
            text.color = color;
            text.alignment = TextAnchor.MiddleCenter;
            text.raycastTarget = false;
            return text;
        }

        /// <summary>The small print of both menus: what is guessed, and below that who made the map.</summary>
        /// <param name="anchor">0 is the lower edge of the parent, 1 the upper one.</param>
        /// <param name="bottom">Height of its lower end above the anchor.</param>
        /// <returns>The text about the map.</returns>
        public static Text CreateSmallPrint(Transform parent, float anchor, float bottom, string attribution)
        {
            // A line is 28 units high. On a 4:3 screen the first text has two of them and the second one four.
            const float guessedHeight = 60f, attributionHeight = 116f, gap = 10f;
            CreateLines("Guessed", Guessed, bottom + attributionHeight + gap, guessedHeight);
            return CreateLines("Attribution", attribution, bottom, attributionHeight);

            Text CreateLines(string name, string content, float from, float height)
            {
                Text text = CreateText(name, parent, content, 24, new Color(1f, 1f, 1f, 0.6f));
                text.alignment = TextAnchor.UpperCenter;
                text.rectTransform.Stretch(anchor, from + height * 0.5f, height);
                return text;
            }
        }

        public static Button CreateButton(string name, Transform parent, string label, Color color, int labelSize = 42)
        {
            Image image = CreateImage(name, parent, Rounded, color, true);
            image.type = Image.Type.Sliced;
            image.pixelsPerUnitMultiplier = 0.35f;
            var button = image.gameObject.AddComponent<Button>();
            button.targetGraphic = image;
            CreateText("Label", image.transform, label, labelSize, Color.white, FontStyle.Bold).rectTransform.Fill();
            return button;
        }

        /// <summary>Round control with an icon, for actions used while playing.</summary>
        public static TouchButton CreateTouchButton(string name, Transform parent, string icon, Vector2 anchor, Vector2 position, float size)
        {
            Image background = CreateImage(name, parent, ArtAssets.Icon("circle"), new Color(0f, 0f, 0f, 0.35f), true);
            background.rectTransform.Place(anchor, position, new Vector2(size, size));
            CreateImage("Ring", background.transform, ArtAssets.Icon("ring"), SoftWhite, false).rectTransform.Fill();
            CreateImage("Icon", background.transform, ArtAssets.Icon(icon), SoftWhite, false).rectTransform.Fill(0.2f, 0.2f, 0.8f, 0.8f);

            var button = background.gameObject.AddComponent<TouchButton>();
            EditorAssets.SetReferences(button, ("background", background));
            return button;
        }

        public static Slider CreateSlider(string name, Transform parent)
        {
            GameObject host = DefaultControls.CreateSlider(new DefaultControls.Resources
            {
                standard = Rounded,
                background = AssetDatabase.GetBuiltinExtraResource<Sprite>("UI/Skin/Background.psd"),
                knob = ArtAssets.Icon("circle")
            });
            host.name = name;
            host.transform.SetParent(parent, false);
            foreach (Transform part in host.GetComponentsInChildren<Transform>(true)) part.gameObject.layer = UiLayer;

            var slider = host.GetComponent<Slider>();
            slider.fillRect.GetComponent<Image>().color = Accent;
            return slider;
        }
    }
}
