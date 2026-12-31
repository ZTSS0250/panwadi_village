using UnityEngine;

namespace Panwadi
{
    /// <summary>What the button for the time in the pause menu goes through. All but the first stop the clock.</summary>
    public enum TimeChoice
    {
        GoesBy,
        Morning,
        Midday,
        Evening,
        Night
    }

    /// <summary>
    /// The course of the day: where the sun and the moon stand, and how bright and of which colour everything is.
    /// The numbers come from Assets/Settings/daylight.json. Keep in step with src/daylight.js of the phone preview.
    /// </summary>
    public sealed class DayCycle : MonoBehaviour
    {
        // The moon takes over once the sun is so far below the horizon, as the sine of the angle.
        const float MoonTakesOver = -0.157f;
        // Lower light would stretch the shadows too far. The sine of 8 degrees.
        const float LowestLight = 0.1391731f;
        // How bright the lower part of the sky is by day.
        const float BrightSky = 0.62f;

        static readonly int Haze = Shader.PropertyToID("_Haze");
        static readonly int Low = Shader.PropertyToID("_Low");
        static readonly int High = Shader.PropertyToID("_High");
        static readonly int Glow = Shader.PropertyToID("_Glow");
        static readonly int CloudLight = Shader.PropertyToID("_CloudLight");
        static readonly int CloudShade = Shader.PropertyToID("_CloudShade");
        static readonly int SunAt = Shader.PropertyToID("_SunAt");
        static readonly int MoonAt = Shader.PropertyToID("_MoonAt");
        static readonly int Cover = Shader.PropertyToID("_Cover");
        static readonly int Stars = Shader.PropertyToID("_Stars");
        static readonly int Flash = Shader.PropertyToID("_Flash");

        [Tooltip("Assets/Settings/daylight.json: the look of the village at some hours of the day.")]
        [SerializeField] TextAsset table;
        [Tooltip("The only directional light. At night it is the moon.")]
        [SerializeField] Light sun;
        [Tooltip("Uses the shader \"Panwadi/Village Sky\".")]
        [SerializeField] Material sky;
        [SerializeField] WeatherController weather;

        DaylightTable course;
        DaylightLook look;
        bool isHeld;

        /// <summary>Hours since midnight, from 0 to 24.</summary>
        public float Hour { get; private set; }

        /// <summary>1 in the dark, 0 by day.</summary>
        public float Darkness => look.Lamps;

        /// <summary>Whole minutes since midnight.</summary>
        public int Minute => Mathf.FloorToInt(Hour * 60f) % 1440;

        /// <summary>For example "5:07 pm".</summary>
        public string Clock
        {
            get
            {
                int minute = Minute, hour = minute / 60;
                return $"{(hour % 12 == 0 ? 12 : hour % 12)}:{minute % 60:D2} {(hour < 12 ? "am" : "pm")}";
            }
        }

        bool IsNight => Hour > course.nightFrom || Hour < course.nightTo;

        void Awake()
        {
            // A copy, or playing in the editor would change the material of the project.
            sky = new Material(sky);
            Load();
        }

        void Start() => RenderSettings.skybox = sky;

        void OnDestroy() => Destroy(sky);

        void Update()
        {
            if (!isHeld) Hour = (Hour + Time.deltaTime / 60f * (IsNight ? course.nightHoursPerMinute : course.hoursPerMinute)) % 24f;
            Show();
        }

        /// <summary>Stops the clock at the chosen time, or lets it go on.</summary>
        public void Choose(TimeChoice choice)
        {
            isHeld = choice != TimeChoice.GoesBy;
            if (isHeld) Hour = HourOf(choice);
        }

        /// <summary>For the editor: the scene is saved as it looks when the game starts.</summary>
        public void ShowStart()
        {
            Load();
            Show();
        }

        static float HourOf(TimeChoice choice) => choice switch
        {
            TimeChoice.Morning => 7.75f,
            TimeChoice.Midday => 12f,
            TimeChoice.Evening => 17.45f,
            _ => 21.5f
        };

        void Load()
        {
            course = DaylightTable.Read(table);
            Hour = course.start;
        }

        /// <summary>Sun or moon, ambient light, haze and sky for this hour and this weather.</summary>
        void Show()
        {
            look = course.At(Hour);
            float cover = weather.Cover, rain = weather.Rain, flash = weather.Flash;

            // Full moon: it stands opposite the sun.
            Vector3 sunAt = SunDirection(), moonAt = -sunAt;
            bool isMoon = sunAt.y < MoonTakesOver;

            // Thick clouds take the sun and the colours away.
            float gloom = Mathf.Clamp01((cover - 0.55f) / 0.4f), grey = 0.75f * gloom, dark = 1f - 0.3f * gloom - 0.22f * rain;
            // Without the moon there would be too little left to find the way on a phone.
            float ambient = (1f + 0.22f * gloom - 0.2f * rain) * (1f + 0.45f * gloom * look.Stars + 5f * flash);
            Color haze = Dull(look.Haze, grey, dark), low = Dull(look.Low, grey, dark), high = Dull(look.High, grey, dark);
            Color above = Dull(look.Above, grey, ambient), below = Dull(look.Below, grey, ambient);

            // Unity wants the colours of lights and of the haze as they look on the screen, and makes linear light of them itself.
            sun.color = look.Light.gamma;
            sun.intensity = look.Strength * (1f - 0.12f * cover) * (1f - 0.95f * gloom);
            // Turned by north and not by up, because the moon passes right overhead.
            sun.transform.rotation = Quaternion.LookRotation(-Raise(isMoon ? moonAt : sunAt), Vector3.forward);
            RenderSettings.ambientSkyColor = above.gamma;
            RenderSettings.ambientEquatorColor = ((above + below) * 0.5f).gamma;
            RenderSettings.ambientGroundColor = below.gamma;
            RenderSettings.fogColor = haze.gamma;
            RenderSettings.fogStartDistance = look.Clear * (1f - 0.85f * rain);
            RenderSettings.fogEndDistance = look.End * (1f - 0.45f * rain);
            // Water mirrors one picture of the sky at every hour, so at least it gets as dark as the sky.
            RenderSettings.reflectionIntensity = Mathf.Clamp01(low.g / BrightSky);

            // The sky takes linear light as it is.
            sky.SetVector(Haze, haze);
            sky.SetVector(Low, low);
            sky.SetVector(High, high);
            sky.SetVector(Glow, look.Glow * (1f - gloom));
            sky.SetVector(CloudLight, look.Light * (look.Strength * (isMoon ? 0.1f : 0.4f) * (1f - 0.6f * gloom)) + haze);
            sky.SetVector(CloudShade, Color.Lerp(haze, high, 0.4f) * (0.82f - 0.2f * rain));
            sky.SetVector(SunAt, sunAt);
            sky.SetVector(MoonAt, moonAt);
            sky.SetFloat(Cover, cover);
            sky.SetFloat(Stars, look.Stars * (1f - gloom));
            sky.SetFloat(Flash, flash);
        }

        /// <summary>Direction to the sun at this place and season. x is east, y is up, z is north.</summary>
        Vector3 SunDirection()
        {
            float turn = (Hour - course.noon) * 15f * Mathf.Deg2Rad, latitude = course.latitude * Mathf.Deg2Rad, declination = course.declination * Mathf.Deg2Rad;
            return new Vector3(
                -Mathf.Cos(declination) * Mathf.Sin(turn),
                Mathf.Sin(latitude) * Mathf.Sin(declination) + Mathf.Cos(latitude) * Mathf.Cos(declination) * Mathf.Cos(turn),
                Mathf.Cos(latitude) * Mathf.Sin(declination) - Mathf.Sin(latitude) * Mathf.Cos(declination) * Mathf.Cos(turn));
        }

        /// <summary>The same direction, but not flatter than the lowest light.</summary>
        static Vector3 Raise(Vector3 towardsLight)
        {
            if (towardsLight.y >= LowestLight) return towardsLight;

            towardsLight.y = 0f;
            return towardsLight.normalized * Mathf.Sqrt(1f - LowestLight * LowestLight) + Vector3.up * LowestLight;
        }

        /// <summary>Towards a cool grey of the same brightness.</summary>
        static Color Dull(Color color, float share, float brightness)
        {
            float grey = 0.21f * color.r + 0.72f * color.g + 0.07f * color.b;
            return Color.Lerp(color, new Color(grey * 0.96f, grey, grey * 1.06f), share) * brightness;
        }
    }
}
