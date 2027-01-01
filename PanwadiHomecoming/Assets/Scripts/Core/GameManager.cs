using System;
using UnityEngine;

namespace Panwadi
{
    public enum GameState
    {
        MainMenu,
        Cinematic,
        Exploring,
        Paused
    }

    /// <summary>
    /// Owns the current game state and pausing. It creates itself before the first scene loads,
    /// so any scene can also be played on its own in the editor.
    /// </summary>
    public sealed class GameManager : MonoBehaviour
    {
        const int TargetFrameRate = 60;

        public static GameManager Instance { get; private set; }

        public event Action<GameState> StateChanged;

        public GameState State { get; private set; } = GameState.MainMenu;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void CreateInstance()
        {
            var host = new GameObject(nameof(GameManager));
            DontDestroyOnLoad(host);
            Instance = host.AddComponent<GameManager>();
        }

        void Awake()
        {
            // Phones that cannot reach 60 run slower; movement and camera do not depend on the frame rate.
            QualitySettings.vSyncCount = 0;
            Application.targetFrameRate = TargetFrameRate;
        }

        public void SetState(GameState next)
        {
            if (next == State) return;

            State = next;
            bool paused = next == GameState.Paused;
            Time.timeScale = paused ? 0f : 1f;
            AudioListener.pause = paused;
            // Somebody who only looks and listens touches nothing, and the phone would go dark and lock itself.
            Screen.sleepTimeout = next is GameState.Exploring or GameState.Cinematic ? SleepTimeout.NeverSleep : SleepTimeout.SystemSetting;
            StateChanged?.Invoke(next);
        }

        void OnApplicationPause(bool paused)
        {
            if (!paused) return;

            // The sensitivity of the camera is not saved before, because the slider changes it with every movement of the finger.
            PlayerPrefs.Save();
            // A phone call or the home button should leave the player at the pause menu.
            if (State == GameState.Exploring) SetState(GameState.Paused);
        }
    }
}
