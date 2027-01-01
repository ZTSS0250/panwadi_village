using System;
using System.Collections.Generic;
using UnityEngine;
using Random = UnityEngine.Random;

namespace Panwadi
{
    /// <summary>How something sounds from where the player is.</summary>
    public readonly struct Heard
    {
        /// <summary>Metres.</summary>
        public readonly float Away;
        /// <summary>0 to 1.</summary>
        public readonly float Loud;
        /// <summary>-1 is only in the left ear, 1 only in the right one.</summary>
        public readonly float Side;
        /// <summary>The highest tones that are left, in hertz.</summary>
        public readonly float Tone;

        public Heard(float away, float loud, float side, float tone)
        {
            Away = away;
            Loud = loud;
            Side = side;
            Tone = tone;
        }
    }

    /// <summary>
    /// What the player hears: engines, horns, rain and thunder, insects, birds, dogs, temple bells and his own steps.
    /// How loud and how often stands in Assets/Settings/soundscape.json. Keep in step with src/sounds.js of the phone preview.
    /// </summary>
    public sealed class AudioManager : MonoBehaviour
    {
        /// <summary>Nobody hears anything softer than this.</summary>
        public const float Silent = 0.004f;
        /// <summary>Everything is played so much softer, because Unity makes no recording louder than it is and the heaviest rain would need that. The Limiter takes it back.</summary>
        public const float Headroom = 0.9f;

        // Seconds.
        const float ThinkEvery = 0.06f;
        // A change of loudness is over after about three times as many seconds.
        const float Smooth = 0.07f;
        // Seconds. Phones play everything a little later than they are told to, so the end of a sound comes later too.
        const float Late = 0.1f;
        // Vehicles that are heard at the same time, and so many more that may still fade out.
        const int MostVehicles = 6, FadingVehicles = 2;
        // Whoever is heard already stays unless another one is this many times louder.
        const float Loyalty = 1.4f;
        // Sounds that come once: so many at the same time, with those that have not begun yet.
        const int MostShots = 16;
        // Even what is right beside him is heard with both ears.
        const float ToOneEar = 0.8f;
        // Metres over which the last of a sound is lost.
        const float FadeOver = 50f;
        // Hertz. Close by all tones are heard, from far away only the low ones, and what is behind him sounds duller.
        const float LowestTone = 900f, HighTones = 13000f, AllTones = 15000f;
        // Metres after which a third of the high tones is left.
        const float HighTonesReach = 55f;
        // Share of the heaviest rain.
        const float RainyFrom = 0.4f;
        // Metres per second. Whoever creeps along does not sound his horn.
        const float HornSpeed = 3f;
        // Unity gives each ear 71 % of a recording with one channel. What comes from all around needs all of it in both.
        const float BothEars = 1.4142f;
        // The middle of the tones in hertz that tyres make on a road, and how sharply the others are cut off.
        const float TyresTone = 750f, TyresSharpness = 0.6f;

        [Tooltip("Assets/Settings/soundscape.json.")]
        [SerializeField] TextAsset settings;
        [Tooltip("Made from the files in Assets/Audio when the scene is built.")]
        [SerializeField] Recording[] recordings;
        [SerializeField] SoundSpots spots;
        [SerializeField] Transform player;
        [SerializeField] Transform cameraTransform;
        [SerializeField] DayCycle day;
        [SerializeField] WeatherController weather;
        [SerializeField] VehicleManager vehicles;

        // Copies of recordings that were made for this scene.
        readonly List<AudioClip> copies = new List<AudioClip>();
        readonly Dictionary<string, Motor> motors = new Dictionary<string, Motor>();
        readonly EngineVoice[] voices = new EngineVoice[MostVehicles + FadingVehicles];
        // The loudest vehicles, the loudest one first.
        readonly Vehicle[] loudest = new Vehicle[MostVehicles];
        readonly float[] loudness = new float[MostVehicles];
        int count;

        readonly Shot[] shots = new Shot[MostShots];
        Caller[] callers;
        Soundscape soundscape;
        SoundLoop rain, insects, sparrows;
        AudioClip rainClip, insectsClip, sparrowsClip;
        AudioClip[] thunder, steps;
        float hornIn;

        // Where he is on the map, x is east and y is north, and the way the camera looks.
        Vector2 ear, ahead;
        // Seconds since the last look around.
        float passed;
        bool isSilent = true;

        /// <summary>What a kind of vehicle sounds like.</summary>
        sealed class Motor
        {
            public Soundscape.Engine Kind;
            public AudioClip Engine;
            public AudioClip[] Horns;
        }

        /// <summary>Birds of one kind, or the dogs, or the bells of a time of the day.</summary>
        sealed class Caller
        {
            public Soundscape.Call Kind;
            public AudioClip[] Cuts;
            public Vector2[] Spots;
            public float Wait;
        }

        /// <summary>For everything that sounds once.</summary>
        sealed class Shot
        {
            readonly AudioSource source;
            readonly AudioLowPassFilter air;
            /// <summary>Seconds until it is over.</summary>
            public float Left;

            public Shot(AudioSource source)
            {
                this.source = source;
                air = source.gameObject.AddComponent<AudioLowPassFilter>();
            }

            public void Play(AudioClip cut, float volume, float side, float tone, float rate, float delay)
            {
                Left = delay + cut.length / rate + Late;
                source.clip = cut;
                source.volume = volume;
                source.panStereo = side;
                source.pitch = rate;
                air.cutoffFrequency = tone;
                source.PlayDelayed(delay);
            }

            public void Stop()
            {
                Left = 0f;
                source.Stop();
            }
        }

        /// <summary>Chosen in the pause menu, which also remembers it.</summary>
        public bool IsOn { get; set; } = true;

        /// <summary>Loudness of everything together.</summary>
        float Volume => soundscape.loud * Headroom;

        /// <summary>Whether anything can be heard at the moment.</summary>
        bool IsHeard => enabled && IsOn && GameManager.Instance.State is GameState.Exploring or GameState.Cinematic;

        /// <summary>Called by the scene builder with all recordings.</summary>
        public void SetUp(Recording[] recordings) => this.recordings = recordings;

        void Awake()
        {
            soundscape = Soundscape.Read(settings);

            rainClip = Cuts("rain")[0];
            insectsClip = Cuts("insects")[0];
            sparrowsClip = Cuts("sparrows")[0];
            thunder = Cuts("thunder");
            steps = Cuts("step");
            foreach (Soundscape.Engine kind in soundscape.engines)
            {
                // Vehicles with the same engine share its copy.
                AudioClip engine = copies.Find(copy => copy.name == kind.sound);
                if (engine == null) engine = Copy(kind.sound, Cuts(kind.sound)[0], EngineVoice.HeadStart);
                motors.Add(kind.kind, new Motor { Kind = kind, Engine = engine, Horns = Cuts(kind.horn) });
            }

            callers = Array.ConvertAll(soundscape.calls, kind => new Caller { Kind = kind, Cuts = Cuts(kind.sound), Spots = spots.Of(kind.at), Wait = Between(kind.every) * Random.value });
            hornIn = Between(soundscape.hornEvery);

            rain = new SoundLoop(CreateSource("Rain"));
            insects = new SoundLoop(CreateSource("Insects"));
            sparrows = new SoundLoop(CreateSource("Sparrows"));
            // Rain on the ground and tyres on the road sound alike once the low and the high tones are gone.
            AudioClip tyres = Copy("tyres", rainClip, 1f, KeepMiddle);
            for (int i = 0; i < voices.Length; i++) voices[i] = new EngineVoice(CreateSource($"Engine_{i}"), CreateSource($"Tyres_{i}"), tyres);
            for (int i = 0; i < shots.Length; i++) shots[i] = new Shot(CreateSource($"Shot_{i}"));

            weather.LightningStruck += Thunder;
            GameManager.Instance.StateChanged += LeaveVillage;
        }

        // VehicleManager has its traffic by now.
        void Start() => vehicles.Traffic.HornSounded += Horn;

        void OnDestroy()
        {
            if (GameManager.Instance != null) GameManager.Instance.StateChanged -= LeaveVillage;
            foreach (AudioClip copy in copies) Destroy(copy);
        }

        // After everybody and the camera have moved.
        void LateUpdate()
        {
            if (!IsHeard)
            {
                // Time without sound does not count, or every bird would call at once when it comes back.
                passed = 0f;
                // In the pause menu everything only waits. GameManager holds it.
                if (!IsOn) Silence();
                return;
            }

            isSilent = false;
            float seconds = Time.deltaTime, share = 1f - Mathf.Exp(-seconds / Smooth), volume = Volume;
            rain.Move(share, volume * BothEars);
            insects.Move(share, volume * BothEars);
            sparrows.Move(share, volume * BothEars);
            foreach (EngineVoice voice in voices) voice.Move(share, volume);
            foreach (Shot shot in shots) shot.Left -= seconds;

            passed += seconds;
            if (passed < ThinkEvery) return;

            Listen(passed);
            passed = 0f;
        }

        /// <summary>One of his shoes touches the ground.</summary>
        /// <param name="speed">How fast he goes, in metres per second.</param>
        public void Step(float speed)
        {
            float rate = Random.Range(0.92f, 1.08f);
            Once(steps, soundscape.steps * (0.6f + 0.12f * Mathf.Min(speed, 5f)), 0f, AllTones, rate);
        }

        /// <summary>Looks around for everything that can be heard.</summary>
        void Listen(float seconds)
        {
            float night = day.Darkness, wet = weather.Rain, heading = cameraTransform.eulerAngles.y * Mathf.Deg2Rad;
            ear = OnMap(player.position);
            ahead = new Vector2(Mathf.Sin(heading), Mathf.Cos(heading));
            rain.Set(rainClip, soundscape.rain * wet);
            insects.Set(insectsClip, soundscape.insects * night * (1f - 0.7f * wet));
            sparrows.Set(sparrowsClip, soundscape.sparrows * (1f - night) * (1f - wet));
            ListenToTraffic(seconds);

            foreach (Caller caller in callers)
            {
                caller.Wait -= seconds;
                if (caller.Wait > 0f) continue;

                Soundscape.Call kind = caller.Kind;
                caller.Wait = Between(kind.every);
                if (day.Hour >= kind.hours[0] && day.Hour < kind.hours[1] && (kind.inRain || wet < RainyFrom)) Call(caller);
            }
        }

        /// <summary>The loudest vehicles get the voices. Now and then one of them sounds its horn.</summary>
        void ListenToTraffic(float seconds)
        {
            FindLoudest();
            foreach (EngineVoice voice in voices)
            {
                if (voice.Vehicle != null && Array.IndexOf(loudest, voice.Vehicle, 0, count) < 0) voice.Rest();
            }

            for (int i = 0; i < count; i++)
            {
                Vehicle vehicle = loudest[i];
                EngineVoice voice = VoiceOf(vehicle) ?? FindFreeVoice();
                // Without one it has to wait until another vehicle has faded out.
                if (voice == null) continue;

                Motor motor = motors[vehicle.Kind];
                voice.Follow(vehicle, motor.Kind, motor.Engine, Hear(vehicle.Spot, soundscape.engineReach), seconds);
            }

            hornIn -= seconds;
            if (hornIn > 0f) return;

            hornIn = Between(soundscape.hornEvery);
            int moving = 0;
            for (int i = 0; i < count; i++) moving += loudest[i].Speed > HornSpeed ? 1 : 0;
            if (moving == 0) return;

            int chosen = Random.Range(0, moving);
            for (int i = 0; i < count; i++)
            {
                if (loudest[i].Speed <= HornSpeed || chosen-- > 0) continue;

                Horn(loudest[i]);
                return;
            }
        }

        void FindLoudest()
        {
            count = 0;
            foreach (Vehicle vehicle in vehicles.Traffic.Vehicles)
            {
                float loud = Hear(vehicle.Spot, soundscape.engineReach).Loud * motors[vehicle.Kind].Kind.loud * (VoiceOf(vehicle) != null ? Loyalty : 1f);
                if (loud <= Silent || count == MostVehicles && loud <= loudness[count - 1]) continue;

                int rank = count < MostVehicles ? count++ : count - 1;
                for (; rank > 0 && loudness[rank - 1] < loud; rank--)
                {
                    loudness[rank] = loudness[rank - 1];
                    loudest[rank] = loudest[rank - 1];
                }

                loudness[rank] = loud;
                loudest[rank] = vehicle;
            }
        }

        void Horn(Vehicle vehicle)
        {
            Heard heard = Hear(vehicle.Spot, soundscape.callReach);
            Once(motors[vehicle.Kind].Horns, heard.Loud, heard.Side, heard.Tone, 0.92f + vehicle.Colour % 9 * 0.02f);
        }

        /// <summary>The farther the lightning, the later and the duller the thunder.</summary>
        void Thunder()
        {
            float late = Random.Range(0.3f, 3.5f), side = Random.Range(-0.5f, 0.5f);
            Once(thunder, soundscape.thunder * (1f - 0.17f * late), side, 12000f / (1f + late), 1f, late);
        }

        /// <summary>Birds, dogs and bells sound from trees, houses and temples that stand around him.</summary>
        void Call(Caller caller)
        {
            Soundscape.Call kind = caller.Kind;
            if (!FindSpot(caller.Spots, kind.away[0], kind.away[1], out Vector2 spot)) return;

            Heard heard = Hear(spot, soundscape.callReach);
            int times = 1 + Random.Range(0, kind.most);
            float delay = 0f;
            for (int i = 0; i < times; i++)
            {
                float loud = heard.Loud * kind.loud * Random.Range(0.75f, 1f), rate = Random.Range(0.96f, 1.04f);
                Once(caller.Cuts, loud, heard.Side, heard.Tone, rate, delay);
                delay += kind.pause * Random.Range(0.8f, 1.3f);
            }
        }

        /// <summary>Any one of the places that are neither too near nor too far.</summary>
        bool FindSpot(Vector2[] places, float nearest, float farthest, out Vector2 spot)
        {
            int around = 0;
            foreach (Vector2 place in places) around += IsAround(place) ? 1 : 0;

            spot = default;
            if (around == 0) return false;

            int chosen = Random.Range(0, around);
            foreach (Vector2 place in places)
            {
                if (!IsAround(place) || chosen-- > 0) continue;

                spot = place;
                break;
            }

            return true;

            bool IsAround(Vector2 place)
            {
                float away = Vector2.Distance(place, ear);
                return away >= nearest && away <= farthest;
            }
        }

        /// <summary>How something sounds that is at this place on the map.</summary>
        /// <param name="reach">Up to so many metres it keeps its full loudness.</param>
        Heard Hear(Vector2 spot, float reach)
        {
            Vector2 way = spot - ear;
            float away = way.magnitude, front = Vector2.Dot(way, ahead) / Mathf.Max(away, 1f), right = (way.x * ahead.y - way.y * ahead.x) / Mathf.Max(away, 3f);
            return new Heard(
                away,
                reach / Mathf.Max(reach, away) * Mathf.Clamp01((soundscape.farthest - away) / FadeOver),
                ToOneEar * right,
                LowestTone + HighTones * Mathf.Exp(-away / HighTonesReach) * (0.8f + 0.2f * front));
        }

        /// <summary>Plays one of these recordings, once.</summary>
        /// <param name="delay">Seconds until it begins.</param>
        void Once(AudioClip[] cuts, float loud, float side, float tone, float rate, float delay = 0f)
        {
            if (!IsHeard || loud < Silent) return;

            AudioClip cut = cuts[Random.Range(0, cuts.Length)];
            foreach (Shot shot in shots)
            {
                if (shot.Left > 0f) continue;

                shot.Play(cut, loud * Volume, side, tone, rate, delay);
                return;
            }
        }

        /// <summary>Behind the main menu the village goes on for a moment, but nobody may hear it.</summary>
        void LeaveVillage(GameState state)
        {
            if (state == GameState.MainMenu) Silence();
        }

        /// <summary>Ends everything at once.</summary>
        void Silence()
        {
            if (isSilent) return;

            isSilent = true;
            rain.Stop();
            insects.Stop();
            sparrows.Stop();
            foreach (EngineVoice voice in voices) voice.Stop();
            foreach (Shot shot in shots) shot.Stop();
        }

        EngineVoice VoiceOf(Vehicle vehicle)
        {
            foreach (EngineVoice voice in voices)
            {
                if (voice.Vehicle == vehicle) return voice;
            }

            return null;
        }

        EngineVoice FindFreeVoice()
        {
            foreach (EngineVoice voice in voices)
            {
                if (voice.IsFree) return voice;
            }

            return null;
        }

        /// <summary>Unity does not place it in the world. How loud it is and from which side it comes is worked out here.</summary>
        AudioSource CreateSource(string name)
        {
            var source = new GameObject(name).AddComponent<AudioSource>();
            source.transform.SetParent(transform, false);
            source.playOnAwake = false;
            source.spatialBlend = 0f;
            return source;
        }

        AudioClip[] Cuts(string name) => Array.Find(recordings, recording => recording.name == name)?.cuts ?? throw new InvalidOperationException($"There is no recording \"{name}\" in the AudioManager.");

        /// <summary>A copy of a recording that is so many times faster, and changed if necessary.</summary>
        AudioClip Copy(string name, AudioClip recording, float rate, Func<float[], float, float[]> change = null)
        {
            var samples = new float[recording.samples];
            if (!recording.GetData(samples, 0)) throw new InvalidOperationException($"The recording {recording.name} cannot be copied. In its import settings \"Load Type\" must be \"Decompress On Load\".");

            if (change != null) samples = change(samples, recording.frequency);
            AudioClip copy = AudioClip.Create(name, samples.Length, 1, Mathf.RoundToInt(recording.frequency * rate), false);
            copy.SetData(samples, 0);
            copies.Add(copy);
            return copy;
        }

        /// <summary>Takes the low and the high tones away.</summary>
        /// <param name="frequency">Samples in each second.</param>
        static float[] KeepMiddle(float[] samples, float frequency)
        {
            // The band-pass filter that browsers have.
            float turn = 2f * Mathf.PI * TyresTone / EngineVoice.TyresRate / frequency, width = Mathf.Sin(turn) / (2f * TyresSharpness), whole = 1f + width;
            float now = width / whole, last = 2f * Mathf.Cos(turn) / whole, beforeLast = (width - 1f) / whole;
            var kept = new float[samples.Length];
            float sample1 = 0f, sample2 = 0f, kept1 = 0f, kept2 = 0f;
            // Twice, because the end of the recording leads back to its beginning.
            for (int i = 0; i < 2 * samples.Length; i++)
            {
                int at = i % samples.Length;
                float value = now * (samples[at] - sample2) + last * kept1 + beforeLast * kept2;
                (sample2, sample1, kept2, kept1) = (sample1, samples[at], kept1, value);
                kept[at] = value;
            }

            return kept;
        }

        static float Between(float[] limits) => Random.Range(limits[0], limits[1]);

        static Vector2 OnMap(Vector3 position) => new Vector2(position.x, position.z);
    }
}
