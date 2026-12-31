using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UI;

namespace Panwadi
{
    /// <summary>Shows the touch controls only while exploring, and runs the pause menu.</summary>
    public sealed class UIManager : MonoBehaviour
    {
        [SerializeField] MobileInputManager input;
        [SerializeField] GameObject touchControls;
        [SerializeField] GameObject pausePanel;
        [SerializeField] Button pauseButton;
        [SerializeField] Button resumeButton;
        [SerializeField] Button mainMenuButton;
        [SerializeField] Slider sensitivitySlider;
        [SerializeField] Text locationLabel;
        [SerializeField] Button streetViewButton;
        [SerializeField] Button satelliteButton;
        [SerializeField] Text attributionLabel;

        [Header("Set in the village scene")]
        [SerializeField] MapManager map;
        [SerializeField] Transform player;
        [SerializeField] Transform cameraTransform;

        void Awake()
        {
            pauseButton.onClick.AddListener(() => GameManager.Instance.SetState(GameState.Paused));
            resumeButton.onClick.AddListener(() => GameManager.Instance.SetState(GameState.Exploring));
            mainMenuButton.onClick.AddListener(ReturnToMainMenu);
            streetViewButton.onClick.AddListener(() => Application.OpenURL(map.Definition.StreetViewLink(player.position, cameraTransform.eulerAngles.y)));
            satelliteButton.onClick.AddListener(() => Application.OpenURL(map.Definition.SatelliteLink(player.position)));

            sensitivitySlider.minValue = MobileInputManager.MinSensitivity;
            sensitivitySlider.maxValue = MobileInputManager.MaxSensitivity;
        }

        void Start()
        {
            // MobileInputManager has loaded the saved value by now.
            sensitivitySlider.SetValueWithoutNotify(input.Sensitivity);
            sensitivitySlider.onValueChanged.AddListener(value => input.Sensitivity = value);
            // The map can be rebuilt from new sources without rebuilding this menu.
            attributionLabel.text = map.Definition.attribution;

            GameManager.Instance.StateChanged += Show;
            Show(GameManager.Instance.State);
        }

        void OnDestroy()
        {
            if (GameManager.Instance != null) GameManager.Instance.StateChanged -= Show;
        }

        void Update()
        {
            // The Android back button arrives as Escape.
            Keyboard keyboard = Keyboard.current;
            if (keyboard == null || !keyboard.escapeKey.wasPressedThisFrame) return;

            GameState state = GameManager.Instance.State;
            if (state == GameState.Exploring) GameManager.Instance.SetState(GameState.Paused);
            else if (state == GameState.Paused) GameManager.Instance.SetState(GameState.Exploring);
        }

        void Show(GameState state)
        {
            touchControls.SetActive(state == GameState.Exploring);
            pausePanel.SetActive(state == GameState.Paused);
            if (state == GameState.Paused) locationLabel.text = map.Definition.Describe(player.position);
        }

        void ReturnToMainMenu()
        {
            GameManager.Instance.SetState(GameState.MainMenu);
            SceneFlow.Load(SceneFlow.MainMenu);
        }
    }
}
