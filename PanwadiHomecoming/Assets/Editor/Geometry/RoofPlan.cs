using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// A sloping roof seen from above. It lies along the smallest rectangle around the house, follows the walls below it and reaches a little beyond them.
    /// Where a corner of the house is missing, the roof steps back too.
    /// </summary>
    sealed class RoofPlan
    {
        const float Overhang = 0.35f;
        const float GableOverhang = 0.25f;

        readonly IReadOnlyList<Vector2> outline;
        readonly Func<int, bool> isHidden;
        readonly Polygon.Box frame;
        /// <summary>Lines across the house where a corner is, in metres along it. The roof has one part between each two of them.</summary>
        readonly List<float> stops = new List<float>();
        /// <summary>How far each part reaches from the middle, in the direction of Frame.Across and the other way: two numbers per part, at its start and at its end.</summary>
        readonly List<float> across = new List<float>(), opposite = new List<float>();

        RoofPlan(IReadOnlyList<Vector2> outline, Polygon.Box frame, Func<int, bool> isHidden)
        {
            // Corners closer together than this count as one.
            const float tiny = 0.05f, beside = 0.01f;
            this.outline = outline;
            this.isHidden = isHidden;
            this.frame = frame;
            var points = new List<Vector2>();
            foreach (Vector2 point in outline) points.Add(new Vector2(Vector2.Dot(point - frame.Centre, frame.Along), Vector2.Dot(point - frame.Centre, frame.Across)));
            List<float> corners = points.ConvertAll(point => point.x);
            corners.Sort();
            stops.Add(corners[0]);
            for (int i = 1; i < corners.Count; i++)
            {
                if (corners[i] - corners[i - 1] < tiny) continue;
                AddReach(points, corners[i - 1] + beside);
                AddReach(points, corners[i] - beside);
                stops.Add(corners[i]);
            }

            Straighten(across);
            Straighten(opposite);
        }

        /// <summary>Null if the house is too crooked, for example with a yard between its walls. "isHidden" says of each wall whether the next house stands against it. The roof ends there.</summary>
        public static RoofPlan Find(IReadOnlyList<Vector2> outline, Polygon.Box frame, Func<int, bool> isHidden)
        {
            const float furthest = 1.2f, step = 0.5f;
            var plan = new RoofPlan(outline, frame, isHidden);
            for (int part = 0; part + 1 < plan.stops.Count; part++)
            {
                float from = plan.stops[part], to = plan.stops[part + 1];
                for (float along = from; along <= to; along += step)
                {
                    float share = (along - from) / (to - from), high = Mathf.Lerp(plan.across[part * 2], plan.across[part * 2 + 1], share), low = -Mathf.Lerp(plan.opposite[part * 2], plan.opposite[part * 2 + 1], share);
                    for (float aside = low; aside <= high; aside += step)
                    {
                        Vector2 spot = frame.Centre + frame.Along * along + frame.Across * aside;
                        if (!Polygon.Contains(outline, spot) && (Polygon.Nearest(outline, spot) - spot).magnitude > furthest) return null;
                    }
                }
            }

            return plan;
        }

        /// <summary>
        /// The parts of one slope as seen by somebody who looks up at it: x is metres to the right of the middle, y metres up the slope from there, both as measured on the map. Corners run clockwise.
        /// "side" is 1 for the slope that falls in the direction of Frame.Across, -1 for the other.
        /// </summary>
        public List<List<Vector2>> Slope(float side, bool endsAtRidge)
        {
            List<float> lower = side > 0f ? across : opposite, upper = side > 0f ? opposite : across;
            var parts = new List<List<Vector2>>();
            for (int i = 0; i + 1 < stops.Count; i++)
            {
                // Cut in the middle, because the walls of the two halves step back in different places.
                AddHalf(i, lower, Vector2.up);
                if (!endsAtRidge) AddHalf(i, upper, Vector2.up * -1f);
            }

            return parts;

            void AddHalf(int i, List<float> reach, Vector2 beyond)
            {
                float from = Edge(i, reach) * side, to = Edge(i + 1, reach) * side, below = Eaves(i, lower, side), above = Eaves(i, upper, -side);
                var part = new List<Vector2>
                {
                    new Vector2(from, -lower[i * 2] - below), new Vector2(from, upper[i * 2] + above),
                    new Vector2(to, upper[i * 2 + 1] + above), new Vector2(to, -lower[i * 2 + 1] - below)
                };
                if (side < 0f) part.Reverse();
                part = Polygon.Cut(part, beyond, 0f);
                if (part.Count > 2) parts.Add(part);
            }
        }

        /// <summary>Where a spot of a slope lies on the map.</summary>
        public Vector2 OnMap(Vector2 spot, float side) => frame.Centre + (frame.Along * spot.x - frame.Across * spot.y) * side;

        /// <summary>How far one part of the roof reaches beyond the wall below its lower edge.</summary>
        float Eaves(int part, List<float> reach, float side) => BeyondWall((stops[part] + stops[part + 1]) * 0.5f, (reach[part * 2] + reach[part * 2 + 1]) * 0.5f * side, Overhang);

        /// <summary>Where the roof steps back, the wider part reaches a little beyond its last wall.</summary>
        float Edge(int stop, List<float> reach)
        {
            float side = ReferenceEquals(reach, across) ? 1f : -1f;
            if (stop == 0) return stops[0] - BeyondWall(stops[0], reach[0] * 0.5f * side, GableOverhang);
            if (stop == stops.Count - 1) return stops[stop] + BeyondWall(stops[stop], reach[stop * 2 - 1] * 0.5f * side, GableOverhang);
            float before = reach[stop * 2 - 1], after = reach[stop * 2];
            return before == after ? stops[stop] : stops[stop] + (before > after ? 1f : -1f) * BeyondWall(stops[stop], (before + after) * 0.5f * side, GableOverhang);
        }

        /// <summary>The usual distance, but none where the wall nearest to this spot stands against the next house.</summary>
        float BeyondWall(float along, float aside, float usual)
        {
            const float none = 0.02f;
            Vector2 spot = frame.Centre + frame.Along * along + frame.Across * aside;
            int best = 0;
            float nearest = float.MaxValue;
            for (int wall = 0; wall < outline.Count; wall++)
            {
                Vector2 start = outline[wall], length = outline[(wall + 1) % outline.Count] - start;
                float away = (start + length * Mathf.Clamp01(Vector2.Dot(spot - start, length) / length.sqrMagnitude) - spot).magnitude;
                if (away >= nearest) continue;
                nearest = away;
                best = wall;
            }

            return isHidden(best) ? none : usual;
        }

        void AddReach(List<Vector2> points, float along)
        {
            float low = float.MaxValue, high = float.MinValue;
            for (int i = 0; i < points.Count; i++)
            {
                Vector2 a = points[i], b = points[(i + 1) % points.Count];
                if (a.x > along == b.x > along) continue;
                float spot = Mathf.Lerp(a.y, b.y, (along - a.x) / (b.x - a.x));
                low = Mathf.Min(low, spot);
                high = Mathf.Max(high, spot);
            }

            across.Add(high);
            opposite.Add(-low);
        }

        /// <summary>The edge of a roof runs straight on over small steps and narrow gaps of the wall.</summary>
        void Straighten(List<float> reach)
        {
            const float smallStep = 0.5f, narrow = 0.7f;
            for (int i = 0; i < reach.Count; i += 2)
            {
                if (stops[i / 2 + 1] - stops[i / 2] >= narrow) continue;
                float before = i > 0 ? reach[i - 1] : float.MinValue, after = i + 2 < reach.Count ? reach[i + 2] : float.MinValue;
                reach[i] = reach[i + 1] = Mathf.Max(Mathf.Max(reach[i], reach[i + 1]), Mathf.Min(before, after));
            }

            for (int i = 0; i < reach.Count; i++)
            {
                if (frame.HalfWidth - reach[i] < smallStep) reach[i] = frame.HalfWidth;
            }

            for (int i = 1; i + 1 < reach.Count; i += 2)
            {
                if (Mathf.Abs(reach[i] - reach[i + 1]) < smallStep) reach[i] = reach[i + 1] = Mathf.Max(reach[i], reach[i + 1]);
            }
        }
    }
}
