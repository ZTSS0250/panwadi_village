// The few things of Unity that the traffic uses, with the same results, so that it can run in a console program.
using System;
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

        public static Vector3 operator -(Vector3 a, Vector3 b) => new Vector3(a.x - b.x, a.y - b.y, a.z - b.z);
    }

    public static class Mathf
    {
        public const float PI = (float)Math.PI;

        public static float Sqrt(float value) => (float)Math.Sqrt(value);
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

    public class ScriptableObject
    {
    }

    public sealed class TooltipAttribute : Attribute
    {
        public TooltipAttribute(string text)
        {
        }
    }

    public static class JsonUtility
    {
        public static T FromJson<T>(string json) => new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Deserialize<T>(json);
    }
}
