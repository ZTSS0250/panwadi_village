using System;
using UnityEngine;
using Random = UnityEngine.Random;

namespace Panwadi
{
    /// <summary>What the button for the weather in the pause menu goes through. All but the first stay.</summary>
    public enum WeatherChoice
    {
        Changes,
        Clear,
        Cloudy,
        Rain
    }

    /// <summary>
    /// The weather: how many clouds there are, when it rains, and lightning.
    /// Keep in step with src/weather.js of the phone preview.
    /// </summary>
    public sealed class WeatherController : MonoBehaviour
    {
        const float ClearCover = 0.22f, CloudyCover = 0.62f;
        const float SecondsToCloudOver = 25f;
        const float SecondsToStartRaining = 8f;
        // It rains only once the sky is nearly covered.
        const float RainyCover = 0.86f;
        // Seconds between two flashes of lightning.
        const float LeastPause = 14f, LongestPause = 40f;
        // The brightest flash is gone after so long.
        const float FlashSeconds = 0.25f;

        // What comes after what when the weather changes by itself, and how many seconds it lasts.
        static readonly (WeatherChoice kind, float shortest, float longest)[] Course =
        {
            (WeatherChoice.Clear, 200f, 320f), (WeatherChoice.Cloudy, 60f, 110f), (WeatherChoice.Rain, 80f, 130f), (WeatherChoice.Cloudy, 40f, 80f)
        };

        WeatherChoice kind;
        bool isHeld;
        int step;
        float left;
        float untilLightning;

        /// <summary>Lightning strikes. Thunder can start here.</summary>
        public event Action LightningStruck;

        /// <summary>Share of the sky that the clouds cover, 0 to 1.</summary>
        public float Cover { get; private set; } = ClearCover;

        /// <summary>How hard it rains, 0 to 1.</summary>
        public float Rain { get; private set; }

        /// <summary>Brightness of the lightning, 0 to 1.</summary>
        public float Flash { get; private set; }

        float WantedCover => kind == WeatherChoice.Clear ? ClearCover : kind == WeatherChoice.Cloudy ? CloudyCover : 1f;

        float WantedRain => kind == WeatherChoice.Rain ? 1f : 0f;

        void Awake() => Choose(WeatherChoice.Changes);

        void Update()
        {
            float seconds = Time.deltaTime;
            left -= seconds;
            if (!isHeld && left < 0f)
            {
                step = (step + 1) % Course.Length;
                Begin(Course[step].kind);
            }

            Cover = Mathf.MoveTowards(Cover, WantedCover, seconds / SecondsToCloudOver);
            Rain = Mathf.MoveTowards(Rain, Cover > RainyCover ? WantedRain : 0f, seconds / SecondsToStartRaining);
            Thunder(seconds);
        }

        /// <summary>Holds one kind of weather, or lets it change by itself from now on. Clouds and rain come slowly.</summary>
        public void Choose(WeatherChoice choice)
        {
            isHeld = choice != WeatherChoice.Changes;
            step = 0;
            Begin(isHeld ? choice : Course[0].kind);
        }

        /// <summary>Shows the chosen weather at once.</summary>
        public void Settle()
        {
            Cover = WantedCover;
            Rain = WantedRain;
        }

        void Begin(WeatherChoice next)
        {
            kind = next;
            left = Random.Range(Course[step].shortest, Course[step].longest);
            untilLightning = LeastPause;
        }

        void Thunder(float seconds)
        {
            Flash = Mathf.Max(0f, Flash - seconds / FlashSeconds);
            if (Rain < 0.9f) return;

            untilLightning -= seconds;
            if (untilLightning > 0f) return;

            untilLightning = Random.Range(LeastPause, LongestPause);
            Flash = Random.Range(0.35f, 0.75f);
            LightningStruck?.Invoke();
        }
    }
}
