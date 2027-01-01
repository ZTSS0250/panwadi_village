// The few things of Unity that the sounds and the traffic use, with the same results, so that they can run in a console program.
// The audio sources can also be mixed into numbers, to see how loud everything is together.
using System;
using System.Collections.Generic;
using System.Web.Script.Serialization;

namespace UnityEngine
{
    public struct Vector2
    {
        public float x, y;

        public Vector2(float x, float y)
        {
            this.x = x;
            this.y = y;
        }

        public float sqrMagnitude => x * x + y * y;
        public float magnitude => (float)Math.Sqrt(sqrMagnitude);
        public Vector2 normalized => magnitude > 1e-5f ? this / magnitude : new Vector2(0f, 0f);

        public static float Dot(Vector2 a, Vector2 b) => a.x * b.x + a.y * b.y;
        public static float Distance(Vector2 a, Vector2 b) => (a - b).magnitude;
        public static Vector2 Lerp(Vector2 a, Vector2 b, float t) => a + (b - a) * Mathf.Clamp01(t);

        public static Vector2 operator +(Vector2 a, Vector2 b) => new Vector2(a.x + b.x, a.y + b.y);
        public static Vector2 operator -(Vector2 a, Vector2 b) => new Vector2(a.x - b.x, a.y - b.y);
        public static Vector2 operator *(Vector2 a, float factor) => new Vector2(a.x * factor, a.y * factor);
        public static Vector2 operator /(Vector2 a, float divisor) => new Vector2(a.x / divisor, a.y / divisor);
    }

    public struct Vector3
    {
        public float x, y, z;

        public Vector3(float x, float y, float z)
        {
            this.x = x;
            this.y = y;
            this.z = z;
        }

        public static Vector3 down => new Vector3(0f, -1f, 0f);

        public static Vector3 operator +(Vector3 a, Vector3 b) => new Vector3(a.x + b.x, a.y + b.y, a.z + b.z);
        public static Vector3 operator -(Vector3 a, Vector3 b) => new Vector3(a.x - b.x, a.y - b.y, a.z - b.z);
        public static Vector3 operator /(Vector3 a, float divisor) => new Vector3(a.x / divisor, a.y / divisor, a.z / divisor);
    }

    public static class Mathf
    {
        public const float PI = (float)Math.PI, Deg2Rad = PI / 180f;

        public static float Sqrt(float value) => (float)Math.Sqrt(value);
        public static float Pow(float value, float power) => (float)Math.Pow(value, power);
        public static float Exp(float power) => (float)Math.Exp(power);
        public static float Sin(float angle) => (float)Math.Sin(angle);
        public static float Cos(float angle) => (float)Math.Cos(angle);
        public static float Tan(float angle) => (float)Math.Tan(angle);
        public static float Atan(float value) => (float)Math.Atan(value);
        public static float Atan2(float y, float x) => (float)Math.Atan2(y, x);
        public static float Abs(float value) => Math.Abs(value);
        public static float Sign(float value) => value >= 0f ? 1f : -1f;
        public static float Min(float a, float b) => a < b ? a : b;
        public static float Max(float a, float b) => a > b ? a : b;
        public static int Min(int a, int b) => a < b ? a : b;
        public static int Max(int a, int b) => a > b ? a : b;
        public static float Clamp(float value, float low, float high) => value < low ? low : value > high ? high : value;
        public static int Clamp(int value, int low, int high) => value < low ? low : value > high ? high : value;
        public static float Clamp01(float value) => Clamp(value, 0f, 1f);
        public static float Lerp(float a, float b, float t) => a + (b - a) * Clamp01(t);
        public static float Repeat(float value, float length) => Clamp(value - (float)Math.Floor(value / length) * length, 0f, length);
        public static float MoveTowards(float current, float target, float most) => Abs(target - current) <= most ? target : current + Sign(target - current) * most;
        public static int FloorToInt(float value) => (int)Math.Floor(value);
        public static int CeilToInt(float value) => (int)Math.Ceiling(value);
        public static int RoundToInt(float value) => (int)Math.Round(value);
    }

    /// <summary>The same dice as in compare.mjs, thrown in the same order.</summary>
    public static class Random
    {
        // A loop begins anywhere in its recording. The two programs do not begin loops at the same moments, so that throws no dice.
        const int LongestList = 1000;

        static long state;

        public static void Seed(int seed) => state = seed * 7919L + 1L;

        public static float value => (float)((state = state * 16807L % 2147483647L) / 2147483647.0);

        public static float Range(float from, float to) => from + (to - from) * value;

        public static int Range(int from, int to) => to > LongestList ? (from + to) / 3 : from + (int)(value * (to - from));
    }

    public static class Time
    {
        public static float deltaTime;
    }

    public class Object
    {
        public string name;

        public static int Destroyed;

        public static void Destroy(Object item) => Destroyed++;
    }

    public class ScriptableObject : Object
    {
    }

    public class Component : Object
    {
        public GameObject gameObject;
        public Transform transform => gameObject.transform;
    }

    public class Behaviour : Component
    {
        public bool enabled = true;
    }

    public class MonoBehaviour : Behaviour
    {
    }

    public sealed class Transform : Component
    {
        public Vector3 position, eulerAngles;
        public Transform parent;

        public void SetParent(Transform parent, bool worldPositionStays) => this.parent = parent;
    }

    public sealed class GameObject : Object
    {
        public readonly Transform transform;
        readonly List<Component> components = new List<Component>();

        public GameObject(string name)
        {
            this.name = name;
            transform = AddComponent<Transform>();
        }

        public T AddComponent<T>() where T : Component, new()
        {
            var component = new T { gameObject = this, name = name };
            components.Add(component);
            return component;
        }

        public T GetComponent<T>() where T : Component => components.Find(component => component is T) as T;
    }

    public sealed class TextAsset : Object
    {
        public string text;
    }

    public enum QueryTriggerInteraction
    {
        UseGlobal,
        Ignore,
        Collide
    }

    /// <summary>Hits a level ground at the height that the test has chosen.</summary>
    public static class Physics
    {
        public static float Ground;

        public static bool Raycast(Vector3 origin, Vector3 direction, out RaycastHit hit, float maxDistance, int layerMask, QueryTriggerInteraction queryTriggerInteraction)
        {
            hit = new RaycastHit { point = new Vector3(origin.x, Ground, origin.z) };
            return origin.y >= Ground && origin.y - Ground <= maxDistance;
        }
    }

    public struct RaycastHit
    {
        public Vector3 point;
    }

    public sealed class AudioClip : Object
    {
        public static readonly List<AudioClip> Made = new List<AudioClip>();

        float[] data;

        public int samples => data.Length;
        public int frequency;
        public int channels = 1;
        public float length => (float)samples / frequency;
        /// <summary>For the test of what happens with wrong import settings.</summary>
        public bool IsCompressed;

        public AudioClip(string name, float[] data, int frequency)
        {
            this.name = name;
            this.data = data;
            this.frequency = frequency;
        }

        public float this[int sample] => data[sample];

        public static AudioClip Create(string name, int lengthSamples, int channels, int frequency, bool stream)
        {
            if (channels != 1 || stream) throw new NotSupportedException();
            var clip = new AudioClip(name, new float[lengthSamples], frequency);
            Made.Add(clip);
            return clip;
        }

        public bool GetData(float[] data, int offsetSamples)
        {
            if (IsCompressed) return false;
            Array.Copy(this.data, offsetSamples, data, 0, data.Length);
            return true;
        }

        public bool SetData(float[] data, int offsetSamples)
        {
            foreach (float sample in data)
            {
                if (!(Math.Abs(sample) <= 1f)) throw new ArgumentOutOfRangeException(nameof(data), "Unity wants samples from -1 to 1.");
            }

            Array.Copy(data, 0, this.data, offsetSamples, data.Length);
            return true;
        }
    }

    public static class AudioListener
    {
        public static bool pause;
    }

    public static class AudioSettings
    {
        /// <summary>Most phones play so many samples in a second.</summary>
        public const int outputSampleRate = 48000;
    }

    /// <summary>Unity's low-pass filter. That it works like the usual one of second order is an assumption: Unity only says that Q is 1.</summary>
    public sealed class AudioLowPassFilter : Behaviour
    {
        public float cutoffFrequency = 5000f;
        double share, last, beforeLast;
        double sample1, sample2, passed1, passed2;

        public void Tune(double perSecond)
        {
            double turn = 2.0 * Math.PI * Math.Min(cutoffFrequency, perSecond * 0.49) / perSecond, width = Math.Sin(turn) / 2.0, whole = 1.0 + width;
            share = (1.0 - Math.Cos(turn)) / 2.0 / whole;
            last = 2.0 * Math.Cos(turn) / whole;
            beforeLast = (width - 1.0) / whole;
        }

        public double Pass(double sample)
        {
            double passed = share * (sample + 2.0 * sample1 + sample2) + last * passed1 + beforeLast * passed2;
            (sample2, sample1, passed2, passed1) = (sample1, sample, passed1, passed);
            return passed;
        }
    }

    public sealed class AudioSource : Behaviour
    {
        /// <summary>All sources, in the order in which they were made.</summary>
        public static readonly List<AudioSource> All = new List<AudioSource>();
        /// <summary>Called for everything that sounds once.</summary>
        public static Action<AudioSource, float> Started = (source, delay) => { };

        float loudness = 1f, speed = 1f, side;
        double at, wait;
        bool isPlaying_;
        AudioLowPassFilter filter;
        // Loudness of both ears at the end of the last piece.
        double left, right;

        public AudioClip clip;
        public bool loop, playOnAwake = true;
        public float spatialBlend;

        public AudioSource() => All.Add(this);

        public bool isPlaying => isPlaying_ && !AudioListener.pause;

        public float volume
        {
            get => loudness;
            set => loudness = InRange(value, 0f, 1f, "volume");
        }

        public float pitch
        {
            get => speed;
            set => speed = InRange(value, 0f, 3f, "pitch");
        }

        public float panStereo
        {
            get => side;
            set => side = InRange(value, -1f, 1f, "panStereo");
        }

        public int timeSamples
        {
            get => (int)at;
            set => at = value;
        }

        public void Play()
        {
            wait = 0.0;
            isPlaying_ = true;
            if (!loop) throw new InvalidOperationException("Sounds that come once are played with PlayDelayed.");
        }

        public void PlayDelayed(float delay)
        {
            if (isPlaying_) throw new InvalidOperationException($"{name} has not finished yet.");
            at = 0.0;
            wait = delay;
            isPlaying_ = true;
            Started(this, delay);
        }

        public void Stop()
        {
            isPlaying_ = false;
            left = right = 0.0;
        }

        /// <summary>Lets time go by without mixing.</summary>
        public void Pass(double seconds)
        {
            if (!isPlaying) return;

            double late = Math.Min(wait, seconds);
            wait -= late;
            at += (seconds - late) * speed * clip.frequency;
            if (loop) at %= clip.samples;
            else if (at >= clip.samples) isPlaying_ = false;
        }

        /// <summary>Adds the next seconds of this source to both ears. Loudness changes evenly over this time, as Unity does it over a block.</summary>
        public void Mix(double[] leftEar, double[] rightEar, int count, double perSecond)
        {
            if (!isPlaying) return;

            filter ??= gameObject.GetComponent<AudioLowPassFilter>();
            filter?.Tune(perSecond);
            // One channel is shared between both ears so that the power stays the same.
            double angle = (side + 1.0) * Math.PI / 4.0, newLeft = Math.Cos(angle) * loudness, newRight = Math.Sin(angle) * loudness, step = speed * clip.frequency / perSecond;
            for (int i = 0; i < count; i++)
            {
                if (wait > 0.0)
                {
                    wait -= 1.0 / perSecond;
                    // A single sound begins with its full loudness.
                    (left, right) = (newLeft, newRight);
                    continue;
                }

                int before = (int)at;
                double sample = clip[before] + (clip[(before + 1) % clip.samples] - clip[before]) * (at - before);
                if (filter != null) sample = filter.Pass(sample);
                double share = (i + 1.0) / count;
                leftEar[i] += sample * (left + (newLeft - left) * share);
                rightEar[i] += sample * (right + (newRight - right) * share);
                at += step;
                if (at < clip.samples) continue;
                if (loop) at -= clip.samples;
                else
                {
                    isPlaying_ = false;
                    break;
                }
            }

            (left, right) = isPlaying_ ? (newLeft, newRight) : (0.0, 0.0);
        }

        float InRange(float value, float low, float high, string what) =>
            value >= low && value <= high ? value : throw new ArgumentOutOfRangeException(what, $"{name}: Unity would not take {value}.");
    }

    [AttributeUsage(AttributeTargets.Class)]
    public sealed class RequireComponent : Attribute
    {
        public RequireComponent(Type component)
        {
        }
    }

    [AttributeUsage(AttributeTargets.Field)]
    public sealed class SerializeField : Attribute
    {
    }

    [AttributeUsage(AttributeTargets.Field)]
    public sealed class TooltipAttribute : Attribute
    {
        public TooltipAttribute(string text)
        {
        }
    }

    [AttributeUsage(AttributeTargets.Field)]
    public sealed class HeaderAttribute : Attribute
    {
        public HeaderAttribute(string text)
        {
        }
    }

    [AttributeUsage(AttributeTargets.Field)]
    public sealed class RangeAttribute : Attribute
    {
        public RangeAttribute(float from, float to)
        {
        }
    }

    public static class JsonUtility
    {
        public static T FromJson<T>(string json) => new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Deserialize<T>(json);
    }
}

namespace Panwadi
{
    using UnityEngine;

    public enum GameState
    {
        MainMenu,
        Cinematic,
        Exploring,
        Paused
    }

    /// <summary>What GameManager.cs does with the state.</summary>
    public sealed class GameManager
    {
        public static readonly GameManager Instance = new GameManager();

        public event Action<GameState> StateChanged;

        public GameState State { get; private set; } = GameState.MainMenu;

        public void SetState(GameState next)
        {
            if (next == State) return;
            State = next;
            AudioListener.pause = next == GameState.Paused;
            StateChanged?.Invoke(next);
        }
    }

    // What the test sets instead of the clock, the weather, the player and the roads.

    public sealed class DayCycle : MonoBehaviour
    {
        public float Hour, Darkness;
    }

    public sealed class WeatherController : MonoBehaviour
    {
        public float Rain;

        public event Action LightningStruck;

        public void Strike() => LightningStruck?.Invoke();
    }

    public sealed class PlayerController : MonoBehaviour
    {
        public float Speed;
    }

    public sealed class VehicleManager : MonoBehaviour
    {
        public const int AllButVehicles = -1;

        public Traffic Traffic;
    }
}
