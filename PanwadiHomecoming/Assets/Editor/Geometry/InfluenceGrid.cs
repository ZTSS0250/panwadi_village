using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// Square grid over the map holding how strongly each spot is affected by nearby things, from 0 to 1.
    /// Used to flatten ground under houses, carve the river and paint the village soil.
    /// </summary>
    public sealed class InfluenceGrid
    {
        readonly float[,] values;
        readonly Rect bounds;
        readonly int size;
        readonly float step;

        public InfluenceGrid(int size, Rect bounds)
        {
            this.size = size;
            this.bounds = bounds;
            step = bounds.width / (size - 1);
            values = new float[size, size];
        }

        /// <summary>Full strength up to "inner" metres from the point, fading to nothing at "outer".</summary>
        public void Stamp(Vector2 centre, float inner, float outer)
        {
            int left = Mathf.Max(0, Mathf.CeilToInt((centre.x - outer - bounds.xMin) / step));
            int right = Mathf.Min(size - 1, Mathf.FloorToInt((centre.x + outer - bounds.xMin) / step));
            int bottom = Mathf.Max(0, Mathf.CeilToInt((centre.y - outer - bounds.yMin) / step));
            int top = Mathf.Min(size - 1, Mathf.FloorToInt((centre.y + outer - bounds.yMin) / step));
            for (int row = bottom; row <= top; row++)
            {
                for (int column = left; column <= right; column++)
                {
                    float x = bounds.xMin + column * step - centre.x, y = bounds.yMin + row * step - centre.y;
                    float t = Mathf.Clamp01((outer - Mathf.Sqrt(x * x + y * y)) / (outer - inner));
                    values[row, column] = Mathf.Max(values[row, column], t * t * (3f - 2f * t));
                }
            }
        }

        public void StampLine(IReadOnlyList<Vector2> line, float inner, float outer, bool closed = false)
        {
            int segments = closed ? line.Count : line.Count - 1;
            for (int i = 0; i < segments; i++)
            {
                Vector2 a = line[i], b = line[(i + 1) % line.Count];
                int stamps = Mathf.Max(1, Mathf.CeilToInt((b - a).magnitude / step));
                for (int k = 0; k <= stamps; k++) Stamp(Vector2.Lerp(a, b, (float)k / stamps), inner, outer);
            }
        }

        public float Sample(float x, float y)
        {
            float column = Mathf.Clamp((x - bounds.xMin) / step, 0f, size - 1.001f);
            float row = Mathf.Clamp((y - bounds.yMin) / step, 0f, size - 1.001f);
            int c = (int)column, r = (int)row;
            float bottom = Mathf.Lerp(values[r, c], values[r, c + 1], column - c);
            float top = Mathf.Lerp(values[r + 1, c], values[r + 1, c + 1], column - c);
            return Mathf.Lerp(bottom, top, row - r);
        }
    }
}
