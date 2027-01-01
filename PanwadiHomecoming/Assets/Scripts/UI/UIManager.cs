using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UI;

namespace Panwadi
{
    /// <summary>Shows the touch controls and the clock only while exploring, and runs the pause menu.</summary>
    public sealed class UIManager : MonoBehaviour
    {
        const string TimeKey = "choice_time";
        const string WeatherKey = "choice_weather";
        const string SoundKey = "choice_sound";

        // In the order of TimeChoice and WeatherChoice. Keep in step with src/main.js of the phone preview.
        static readonly string[] TimeLabels = { "Time: goes by", "Time: morning", "Time: midday", "Time: evening", "Time: night" };
        static readonly string[] WeatherLabels = { "Weather: changes", "Weather: clear", "Weather: cloudy", "Weather: rain" };
        static readonly string[] SoundLabels = { "Sounds: on", "Sounds: off" };

        [SerializeField] MobileInputManager input;
        [SerializeField] GameObject touchControls;
        [SerializeField] GameObject pausePanel;
        [SerializeField] Button pauseButton;
        [SerializeField] Button resumeButton;
        [SerializeField] Button mainMenuButton;
        [SerializeField] Slider sensitivitySlider;
        [SerializeField] Button timeButton;
        [SerializeField] Button weatherButton;
        [SerializeField] Button soundButton;
        [SerializeField] Text clockLabel;
        [SerializeField] Text locationLabel;
        [SerializeField] Button streetViewButton;
        [SerializeField] Button satelliteButton;
        [SerializeField] Text attributionLabel;

        [Header("Set in the village scene")]
        [SerializeField] MapManager map;
        [SerializeField] Transform player;
        [SerializeField] Transform cameraTransform;
        [SerializeField] DayCycle day;
        [SerializeField] WeatherController weather;
        [SerializeField] AudioManager sounds;

        int shownMinute = -1;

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
            ConnectChoice(timeButton, TimeKey, TimeLabels, (choice, isTapped) => day.Choose((TimeChoice)choice));
            ConnectChoice(weatherButton, WeatherKey, WeatherLabels, (choice, isTapped) =>
            {
                weather.Choose((WeatherChoice)choice);
                // Nobody wants to wait until the chosen clouds have come.
                if (isTapped || choice != (int)WeatherChoice.Changes) weather.Settle();
            });
            ConnectChoice(soundButton, SoundKey, SoundLabels, (choice, isTapped) => sounds.IsOn = choice == 0);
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
            ShowClock();

            // The Android back button arrives as Escape.
            Keyboard keyboard = Keyboard.current;
            if (keyboard == null || !keyboard.escapeKey.wasPressedThisFrame) return;

            GameState state = GameManager.Instance.State;
            if (state == GameState.Exploring) GameManager.Instance.SetState(GameState.Paused);
            else if (state == GameState.Paused) GameManager.Instance.SetState(GameState.Exploring);
        }

        /// <summary>A button that goes on to the next choice with each tap. The choice is kept for the next start.</summary>
        static void ConnectChoice(Button button, string key, string[] labels, Action<int, bool> apply)
        {
            var label = button.GetComponentInChildren<Text>(true);
            int choice = PlayerPrefs.GetInt(key, 0);
            if (choice < 0 || choice >= labels.Length) choice = 0;

            button.onClick.AddListener(() =>
            {
                choice = (choice + 1) % labels.Length;
                PlayerPrefs.SetInt(key, choice);
                // By itself Unity saves only when the game quits, but on a phone the player just swipes it away.
                PlayerPrefs.Save();
                ShowChoice(true);
            });
            ShowChoice(false);

            void ShowChoice(bool isTapped)
            {
                label.text = labels[choice];
                apply(choice, isTapped);
            }
        }

        /// <summary>Writes only when another minute has begun, because every new text costs memory.</summary>
        void ShowClock()
        {
            if (day.Minute == shownMinute) return;

            shownMinute = day.Minute;
            clockLabel.text = day.Clock;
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
