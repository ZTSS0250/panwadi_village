using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Helpers for lines on the map, such as the middle of a road. Points are metres east and north.</summary>
    static class MapLine
    {
        public static float Length(IReadOnlyList<Vector2> line)
        {
            float length = 0f;
            for (int i = 1; i < line.Count; i++) length += (line[i] - line[i - 1]).magnitude;
            return length;
        }

        /// <summary>The spot so many metres along a line, and the direction of the line there.</summary>
        public static Vector2 PointAfter(IReadOnlyList<Vector2> line, float travelled, out Vector2 along)
        {
            along = Vector2.up;
            for (int i = 1; i < line.Count; i++)
            {
                float length = (line[i] - line[i - 1]).magnitude;
                along = (line[i] - line[i - 1]).normalized;
                if (travelled <= length) return line[i - 1] + along * travelled;
                travelled -= length;
            }

            return line[line.Count - 1];
        }

        /// <summary>Metres from a spot to the line. "travelled" says how far along the line the nearest point is.</summary>
        public static float Distance(IReadOnlyList<Vector2> line, Vector2 spot, out float travelled)
        {
            float best = float.MaxValue, passed = 0f;
            travelled = 0f;
            for (int i = 1; i < line.Count; i++)
            {
                Vector2 side = line[i] - line[i - 1];
                float length = side.magnitude, at = Mathf.Clamp(Vector2.Dot(spot - line[i - 1], side) / Mathf.Max(0.0001f, length), 0f, length), distance = (line[i - 1] + side.normalized * at - spot).magnitude;
                if (distance < best)
                {
                    best = distance;
                    travelled = passed + at;
                }

                passed += length;
            }

            return best;
        }

        /// <summary>The same line with one more point, so many metres along it.</summary>
        public static List<Vector2> WithPoint(IReadOnlyList<Vector2> line, float travelled)
        {
            var points = new List<Vector2> { line[0] };
            for (int i = 1; i < line.Count; i++)
            {
                float length = (line[i] - line[i - 1]).magnitude;
                if (travelled > 0f && travelled < length) points.Add(Vector2.Lerp(line[i - 1], line[i], travelled / length));
                travelled -= length;
                points.Add(line[i]);
            }

            return points;
        }
    }
}
