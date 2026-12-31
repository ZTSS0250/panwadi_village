using UnityEngine;

namespace Panwadi
{
    /// <summary>Keeps its RectTransform inside the part of the screen not covered by a notch or rounded corners.</summary>
    [RequireComponent(typeof(RectTransform))]
    public sealed class SafeAreaFitter : MonoBehaviour
    {
        Rect appliedArea;
        Vector2Int appliedScreen;

        void OnEnable() => Apply();

        void Update()
        {
            // Changes when the phone is turned round to the other landscape direction.
            if (Screen.safeArea != appliedArea || Screen.width != appliedScreen.x || Screen.height != appliedScreen.y) Apply();
        }

        void Apply()
        {
            appliedArea = Screen.safeArea;
            appliedScreen = new Vector2Int(Screen.width, Screen.height);
            if (appliedScreen.x <= 0 || appliedScreen.y <= 0) return;

            var rect = (RectTransform)transform;
            rect.anchorMin = new Vector2(appliedArea.xMin / appliedScreen.x, appliedArea.yMin / appliedScreen.y);
            rect.anchorMax = new Vector2(appliedArea.xMax / appliedScreen.x, appliedArea.yMax / appliedScreen.y);
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
        }
    }
}
