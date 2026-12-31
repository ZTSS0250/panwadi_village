using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Heights of the land on a square grid over the map, in metres above the map's zero level.</summary>
    public sealed class HeightGrid
    {
        /// <summary>A line or an area where the land is brought to certain heights, for example a road, a river bed or the plot of a house.</summary>
        public sealed class Strip
        {
            public List<Vector2> Points;
            /// <summary>One for each point.</summary>
            public List<float> Heights;
            /// <summary>The land has the height of the line up to this distance from it...</summary>
            public float Inner;
            /// <summary>...and keeps its own height from here on.</summary>
            public float Outer;
            /// <summary>The points are the outline of an area, and everything inside it counts as well.</summary>
            public bool IsArea;
            /// <summary>Decides who gets his way where strips meet.</summary>
            public float Importance = 1f;
        }

        readonly float[,] heights;
        readonly Rect bounds;
        readonly int size;
        readonly float step;

        /// <summary>Smooth surface through a coarse grid that covers the same area (uniform cubic B-spline).</summary>
        public HeightGrid(int size, Rect bounds, IReadOnlyList<float> coarse, int coarseSize) : this(size, bounds)
        {
            float scale = (coarseSize - 1f) / (size - 1f);
            for (int row = 0; row < size; row++)
            {
                for (int column = 0; column < size; column++)
                {
                    int i = Mathf.Min(coarseSize - 2, (int)(column * scale)), j = Mathf.Min(coarseSize - 2, (int)(row * scale));
                    Vector4 across = SplineWeights(column * scale - i), up = SplineWeights(row * scale - j);
                    float sum = 0f;
                    for (int m = 0; m < 4; m++)
                    {
                        for (int n = 0; n < 4; n++) sum += up[m] * across[n] * coarse[Mathf.Clamp(j + m - 1, 0, coarseSize - 1) * coarseSize + Mathf.Clamp(i + n - 1, 0, coarseSize - 1)];
                    }

                    heights[row, column] = sum;
                }
            }
        }

        public HeightGrid(HeightGrid original) : this(original.size, original.bounds) => System.Array.Copy(original.heights, heights, heights.Length);

        HeightGrid(int size, Rect bounds)
        {
            this.size = size;
            this.bounds = bounds;
            step = bounds.width / (size - 1);
            heights = new float[size, size];
        }

        static Vector4 SplineWeights(float t)
        {
            float s = 1f - t;
            return new Vector4(s * s * s, 3f * t * t * t - 6f * t * t + 4f, 3f * s * s * s - 6f * s * s + 4f, t * t * t) * (1f / 6f);
        }

        public float Sample(float x, float y)
        {
            float column = Mathf.Clamp((x - bounds.xMin) / step, 0f, size - 1.001f);
            float row = Mathf.Clamp((y - bounds.yMin) / step, 0f, size - 1.001f);
            int c = (int)column, r = (int)row;
            return Mathf.Lerp(Mathf.Lerp(heights[r, c], heights[r, c + 1], column - c), Mathf.Lerp(heights[r + 1, c], heights[r + 1, c + 1], column - c), row - r);
        }

        /// <summary>Strip along a line with the heights of the land, evened out over about "smoothing" metres.</summary>
        public Strip Follow(IReadOnlyList<Vector2> line, float inner, float outer, float smoothing, float importance = 1f)
        {
            const float spacing = 4f;
            var points = new List<Vector2> { line[0] };
            for (int i = 1; i < line.Count; i++)
            {
                int pieces = Mathf.Max(1, Mathf.CeilToInt((line[i] - line[i - 1]).magnitude / spacing));
                for (int k = 1; k <= pieces; k++) points.Add(Vector2.Lerp(line[i - 1], line[i], (float)k / pieces));
            }

            var strip = new Strip { Points = points, Heights = points.ConvertAll(p => Sample(p.x, p.y)), Inner = inner, Outer = outer, Importance = importance };
            Smooth(strip.Heights, Mathf.CeilToInt(2f * smoothing * smoothing / (spacing * spacing)));
            return strip;
        }

        /// <summary>Takes the mean of each value and its neighbours, again and again. Both ends stay, so that lines that meet still meet.</summary>
        static void Smooth(List<float> values, int rounds)
        {
            for (int round = 0; round < rounds; round++)
            {
                float before = values[0];
                for (int i = 1; i < values.Count - 1; i++)
                {
                    float here = values[i];
                    values[i] = 0.25f * before + 0.5f * here + 0.25f * values[i + 1];
                    before = here;
                }
            }
        }

        /// <summary>Brings the land to the height of the strips. Where some of them meet, the land gets a height in between.</summary>
        public void Level(IEnumerable<Strip> strips)
        {
            var wanted = new Dictionary<int, (float weights, float heights, float strongest)>();
            foreach (Strip strip in strips)
            {
                foreach (KeyValuePair<int, (float distance, float height)> node in Nearest(strip))
                {
                    float t = Mathf.Clamp01((strip.Outer - node.Value.distance) / (strip.Outer - strip.Inner));
                    float strength = t * t * (3f - 2f * t);
                    // The third power lets the closest strip decide.
                    float weight = strip.Importance * strength * strength * strength + 1e-9f;
                    wanted.TryGetValue(node.Key, out (float weights, float heights, float strongest) sum);
                    wanted[node.Key] = (sum.weights + weight, sum.heights + weight * node.Value.height, Mathf.Max(sum.strongest, strength));
                }
            }

            foreach (KeyValuePair<int, (float weights, float heights, float strongest)> node in wanted)
            {
                int row = node.Key / size, column = node.Key % size;
                heights[row, column] = Mathf.Lerp(heights[row, column], node.Value.heights / node.Value.weights, node.Value.strongest);
            }
        }

        /// <summary>For each grid point close to a strip: how far it is, and the height of the strip there.</summary>
        Dictionary<int, (float distance, float height)> Nearest(Strip strip)
        {
            var nearest = new Dictionary<int, (float distance, float height)>();
            for (int i = strip.IsArea ? 0 : 1; i < strip.Points.Count; i++)
            {
                int before = (i + strip.Points.Count - 1) % strip.Points.Count;
                Vector2 a = strip.Points[before], b = strip.Points[i], along = b - a;
                foreach ((int key, Vector2 p) in Around(Vector2.Min(a, b), Vector2.Max(a, b), strip.Outer))
                {
                    float share = Mathf.Clamp01(Vector2.Dot(p - a, along) / Mathf.Max(0.0001f, along.sqrMagnitude));
                    float distance = (p - a - along * share).magnitude;
                    if (distance >= strip.Outer || nearest.TryGetValue(key, out (float distance, float height) best) && best.distance <= distance) continue;
                    nearest[key] = (distance, Mathf.Lerp(strip.Heights[before], strip.Heights[i], share));
                }
            }

            if (strip.IsArea)
            {
                Box(strip.Points, out Vector2 min, out Vector2 max);
                foreach ((int key, Vector2 p) in Around(min, max, 0f))
                {
                    if (Polygon.Contains(strip.Points, p)) nearest[key] = (0f, strip.Heights[0]);
                }
            }

            return nearest;
        }

        /// <summary>Makes a hollow for a pond, with a flat shore around it that is always higher than the water.</summary>
        public void Flood(IReadOnlyList<Vector2> edge, float level)
        {
            const float depth = 0.9f, bank = 24f, shoreSlope = 0.06f, lowestShore = 0.15f;
            Box(edge, out Vector2 min, out Vector2 max);
            foreach ((int key, Vector2 p) in Around(min, max, bank))
            {
                float distance = float.MaxValue;
                for (int i = 0; i < edge.Count; i++)
                {
                    Vector2 a = edge[i], along = edge[(i + 1) % edge.Count] - a;
                    distance = Mathf.Min(distance, (p - a - along * Mathf.Clamp01(Vector2.Dot(p - a, along) / Mathf.Max(0.0001f, along.sqrMagnitude))).magnitude);
                }

                int row = key / size, column = key % size;
                if (Polygon.Contains(edge, p))
                {
                    heights[row, column] = level - depth * Mathf.Clamp01(distance / 12f);
                }
                else if (distance < bank)
                {
                    float shore = distance * shoreSlope, t = distance / bank;
                    heights[row, column] = Mathf.Max(level + Mathf.Min(shore, lowestShore), Mathf.Lerp(level + shore, heights[row, column], t * t * (3f - 2f * t)));
                }
            }
        }

        /// <summary>Lowers the land by up to "depth" metres.</summary>
        public void Sink(InfluenceGrid where, float depth)
        {
            foreach ((int key, Vector2 p) in Around(bounds.min, bounds.max, 0f)) heights[key / size, key % size] -= depth * where.Sample(p.x, p.y);
        }

        static void Box(IReadOnlyList<Vector2> points, out Vector2 min, out Vector2 max)
        {
            min = max = points[0];
            foreach (Vector2 point in points)
            {
                min = Vector2.Min(min, point);
                max = Vector2.Max(max, point);
            }
        }

        /// <summary>The grid points in a box.</summary>
        IEnumerable<(int key, Vector2 position)> Around(Vector2 min, Vector2 max, float margin)
        {
            int left = Mathf.Max(0, Mathf.CeilToInt((min.x - margin - bounds.xMin) / step)), right = Mathf.Min(size - 1, Mathf.FloorToInt((max.x + margin - bounds.xMin) / step));
            int bottom = Mathf.Max(0, Mathf.CeilToInt((min.y - margin - bounds.yMin) / step)), top = Mathf.Min(size - 1, Mathf.FloorToInt((max.y + margin - bounds.yMin) / step));
            for (int row = bottom; row <= top; row++)
            {
                for (int column = left; column <= right; column++) yield return (row * size + column, new Vector2(bounds.xMin + column * step, bounds.yMin + row * step));
            }
        }
    }
}
