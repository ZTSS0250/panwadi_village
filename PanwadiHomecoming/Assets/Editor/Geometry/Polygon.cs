using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Footprint helpers. Points are map positions: x is east and y is north, in metres.</summary>
    public static class Polygon
    {
        /// <summary>Positive when the points run counter-clockwise on the map.</summary>
        public static float SignedArea(IReadOnlyList<Vector2> points)
        {
            float doubled = 0f;
            for (int i = 0; i < points.Count; i++) doubled += Cross(points[i], points[(i + 1) % points.Count]);
            return doubled * 0.5f;
        }

        public static Vector2 Centre(IReadOnlyList<Vector2> points)
        {
            Vector2 sum = Vector2.zero;
            foreach (Vector2 point in points) sum += point;
            return sum / points.Count;
        }

        /// <summary>Copy that runs clockwise and has no repeated neighbouring points.</summary>
        public static List<Vector2> Clockwise(IReadOnlyList<Vector2> points)
        {
            var result = new List<Vector2>();
            foreach (Vector2 point in points)
            {
                if (result.Count == 0 || (point - result[result.Count - 1]).sqrMagnitude > 0.0025f) result.Add(point);
            }

            while (result.Count > 1 && (result[0] - result[result.Count - 1]).sqrMagnitude <= 0.0025f) result.RemoveAt(result.Count - 1);
            if (SignedArea(result) > 0f) result.Reverse();
            return result;
        }

        /// <summary>Moves every wall of a clockwise outline outwards.</summary>
        public static List<Vector2> Grow(IReadOnlyList<Vector2> points, float distance)
        {
            var result = new List<Vector2>();
            for (int i = 0; i < points.Count; i++)
            {
                Vector2 before = (points[i] - points[(i + points.Count - 1) % points.Count]).normalized, after = (points[(i + 1) % points.Count] - points[i]).normalized;
                Vector2 outwards = new Vector2(-before.y - after.y, before.x + after.x).normalized;
                float corner = Mathf.Max(0.5f, Vector2.Dot(outwards, new Vector2(-after.y, after.x)));
                result.Add(points[i] + outwards * (distance / corner));
            }

            return result;
        }

        /// <summary>A rectangle that may be turned.</summary>
        public struct Box
        {
            public Vector2 Centre;
            /// <summary>Direction of the longer sides.</summary>
            public Vector2 Along;
            public float HalfLength, HalfWidth;

            public Vector2 Across => new Vector2(Along.y, -Along.x);
            public float Area => 4f * HalfLength * HalfWidth;
        }

        /// <summary>The smallest rectangle around an outline. One of its sides always lies along a wall.</summary>
        public static Box SmallestBox(IReadOnlyList<Vector2> points)
        {
            var best = new Box { HalfLength = float.MaxValue, HalfWidth = 1f };
            for (int i = 0; i < points.Count; i++)
            {
                Vector2 along = (points[(i + 1) % points.Count] - points[i]).normalized, across = new Vector2(along.y, -along.x);
                Vector2 min = new Vector2(float.MaxValue, float.MaxValue), max = min * -1f;
                foreach (Vector2 point in points)
                {
                    var spot = new Vector2(Vector2.Dot(point, along), Vector2.Dot(point, across));
                    min = Vector2.Min(min, spot);
                    max = Vector2.Max(max, spot);
                }

                Vector2 middle = (min + max) * 0.5f, half = (max - min) * 0.5f;
                if (half.x * half.y >= best.HalfLength * best.HalfWidth) continue;
                bool isLong = half.x >= half.y;
                best = new Box { Centre = along * middle.x + across * middle.y, Along = isLong ? along : across, HalfLength = isLong ? half.x : half.y, HalfWidth = isLong ? half.y : half.x };
            }

            return best;
        }

        /// <summary>The part of a convex shape that reaches no further than this in a direction.</summary>
        public static List<Vector2> Cut(IReadOnlyList<Vector2> shape, Vector2 direction, float furthest)
        {
            var result = new List<Vector2>();
            for (int i = 0; i < shape.Count; i++)
            {
                Vector2 a = shape[i], b = shape[(i + 1) % shape.Count];
                float beyondA = Vector2.Dot(a, direction) - furthest, beyondB = Vector2.Dot(b, direction) - furthest;
                if (beyondA <= 0f) Add(a);
                if (beyondA * beyondB < 0f) Add(Vector2.Lerp(a, b, beyondA / (beyondA - beyondB)));
            }

            return result;

            // Not the same corner twice.
            void Add(Vector2 point)
            {
                const float same = 0.005f;
                if (!result.Exists(other => (other - point).sqrMagnitude < same * same)) result.Add(point);
            }
        }

        /// <summary>The part of a convex shape between two parallel lines.</summary>
        public static List<Vector2> Between(IReadOnlyList<Vector2> shape, Vector2 direction, float from, float to) => Cut(Cut(shape, direction, to), direction * -1f, -from);

        /// <summary>The point on the outline that is closest to a spot.</summary>
        public static Vector2 Nearest(IReadOnlyList<Vector2> points, Vector2 spot)
        {
            Vector2 best = points[0];
            for (int i = 0; i < points.Count; i++)
            {
                Vector2 from = points[i], side = points[(i + 1) % points.Count] - from;
                Vector2 candidate = from + side * Mathf.Clamp01(Vector2.Dot(spot - from, side) / Mathf.Max(0.0001f, side.sqrMagnitude));
                if ((candidate - spot).sqrMagnitude < (best - spot).sqrMagnitude) best = candidate;
            }

            return best;
        }

        public static bool Contains(IReadOnlyList<Vector2> points, Vector2 p)
        {
            bool inside = false;
            for (int i = 0, j = points.Count - 1; i < points.Count; j = i++)
            {
                Vector2 a = points[i], b = points[j];
                if (a.y > p.y != b.y > p.y && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
            }

            return inside;
        }

        /// <summary>Ear clipping. Takes a clockwise polygon and returns triangles that face up when laid on the ground.</summary>
        public static List<int> Triangulate(IReadOnlyList<Vector2> points)
        {
            var triangles = new List<int>();
            var remaining = new List<int>();
            for (int i = 0; i < points.Count; i++) remaining.Add(i);

            while (remaining.Count > 2)
            {
                int ear = FindEar(points, remaining);
                if (ear < 0) break; // Only a self-crossing outline has no ear left.

                int count = remaining.Count;
                triangles.Add(remaining[(ear + count - 1) % count]);
                triangles.Add(remaining[ear]);
                triangles.Add(remaining[(ear + 1) % count]);
                remaining.RemoveAt(ear);
            }

            return triangles;
        }

        static int FindEar(IReadOnlyList<Vector2> points, List<int> remaining)
        {
            int count = remaining.Count;
            for (int i = 0; i < count; i++)
            {
                Vector2 a = points[remaining[(i + count - 1) % count]];
                Vector2 b = points[remaining[i]];
                Vector2 c = points[remaining[(i + 1) % count]];
                if (Cross(b - a, c - b) >= 0f) continue; // Inward corner.

                bool blocked = false;
                for (int k = 2; k < count - 1 && !blocked; k++)
                {
                    Vector2 p = points[remaining[(i + k) % count]];
                    blocked = Cross(b - a, p - a) < 0f && Cross(c - b, p - b) < 0f && Cross(a - c, p - c) < 0f;
                }

                if (!blocked) return i;
            }

            return -1;
        }

        static float Cross(Vector2 a, Vector2 b) => a.x * b.y - a.y * b.x;
    }
}
