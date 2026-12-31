using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Strips that follow a line on the map: roads, railway ballast, rails and water.</summary>
    public static class RibbonMesh
    {
        public struct Profile
        {
            /// <summary>Sideways shift from the line, positive to the right of its direction.</summary>
            public float Offset;
            public float HalfWidth;
            /// <summary>Height of the land at a spot. Top and Bottom are counted from there. Leave it out for level land.</summary>
            public Func<float, float, float> Ground;
            public float Top;
            /// <summary>For ramps: the height of the top so many metres along the line. Replaces Top.</summary>
            public Func<float, float> TopAlong;
            public float Bottom;
            /// <summary>How far the sloping sides reach beyond the flat top.</summary>
            public float Slope;
            /// <summary>Both sides show this share of the texture, counted from its left edge. It should hold no lines or sleepers. 0 = only the colour of the edge.</summary>
            public float SideTexture;
            /// <summary>Where the sides begin in the texture, if not at its left edge. Below 0 is near its right edge, for a texture that repeats sideways.</summary>
            public float SideStart;
            /// <summary>Sides and ends are lit like the top, so that they do not stand out from the flat ground beside them.</summary>
            public bool SoftSides;
            /// <summary>For a texture that holds several strips side by side: where this one starts and how wide it is. Leave both out to use all of it.</summary>
            public float StripStart, StripWidth;
            /// <summary>For a strip along the right edge whose picture changes on the way: the share of the width where it begins, and its place in the texture so many metres along the line.</summary>
            public float EdgeStart;
            public Func<float, float> EdgeTexture;
            /// <summary>The direction of another strip that leads to the start of this one, and of one that goes on after its end. Both are then cut along the same line, so that no gap opens in the bend. Zero if there is none.</summary>
            public Vector2 Before, After;
            /// <summary>Only the top, for water and for ramps whose sides are made of something else. Those are a second strip with OnlySides. Neither has ends.</summary>
            public bool OnlyTop, OnlySides;
            /// <summary>Metres covered by one repeat of the texture.</summary>
            public float TextureLength;
        }

        const float LongestMitre = 2f;

        public static void Append(MeshBuffer mesh, IReadOnlyList<Vector2> line, Profile profile)
        {
            List<Vector2> points = WithoutRepeats(line);
            if (points.Count < 2) return;
            if (profile.Ground != null) points = AlongGround(points, profile.Ground, profile.HalfWidth + profile.Slope);

            float travelled = 0f, start = profile.StripStart, width = profile.StripWidth > 0f ? profile.StripWidth : 1f;
            float topEdge = start + width * (profile.SideStart != 0f ? profile.SideStart : 0.005f), foot = start + width * Mathf.Max(0.01f, profile.SideTexture);
            float mainWidth = profile.EdgeTexture != null ? profile.EdgeStart : 1f;
            Section first = default, previous = default;
            for (int i = 0; i < points.Count; i++)
            {
                float half = i > 0 ? (points[i] - points[i - 1]).magnitude * 0.5f : 0f;
                travelled += half * 2f;
                if (profile.TopAlong != null) profile.Top = profile.TopAlong(travelled);
                Section current = CreateSection(points, i, profile, travelled / profile.TextureLength);
                if (i == 0)
                {
                    first = current;
                }
                else
                {
                    Vector3 up = Vector3.up, nearEdge = previous.TopRight, farEdge = current.TopRight;
                    if (profile.EdgeTexture != null)
                    {
                        float edge = profile.EdgeTexture(travelled - half);
                        nearEdge = Vector3.Lerp(previous.TopLeft, previous.TopRight, mainWidth);
                        farEdge = Vector3.Lerp(current.TopLeft, current.TopRight, mainWidth);
                        AppendStrip(mesh, previous, current, nearEdge, farEdge, current.TopRight, previous.TopRight, edge, edge + width * (1f - mainWidth));
                    }

                    if (!profile.OnlySides) up = AppendStrip(mesh, previous, current, previous.TopLeft, current.TopLeft, farEdge, nearEdge, start, start + width * mainWidth);
                    if (!profile.OnlyTop)
                    {
                        Vector3? light = profile.SoftSides ? up : (Vector3?)null;
                        AppendStrip(mesh, previous, current, previous.FootLeft, current.FootLeft, current.TopLeft, previous.TopLeft, foot, topEdge, light);
                        AppendStrip(mesh, previous, current, previous.TopRight, current.TopRight, current.FootRight, previous.FootRight, topEdge, foot, light);
                    }
                }

                previous = current;
            }

            if (profile.OnlyTop || profile.OnlySides) return;
            Vector3? endLight = profile.SoftSides ? Vector3.up : (Vector3?)null;
            AppendStrip(mesh, first, first, first.FootLeft, first.TopLeft, first.TopRight, first.FootRight, start, start + width * 0.01f, endLight);
            AppendStrip(mesh, previous, previous, previous.FootRight, previous.TopRight, previous.TopLeft, previous.FootLeft, start, start + width * 0.01f, endLight);
        }

        struct Section
        {
            public Vector3 FootLeft, TopLeft, TopRight, FootRight;
            public float V;
        }

        static Section CreateSection(List<Vector2> points, int i, Profile profile, float v)
        {
            Vector2 incoming = i > 0 ? (points[i] - points[i - 1]).normalized : profile.Before;
            Vector2 outgoing = i < points.Count - 1 ? (points[i + 1] - points[i]).normalized : profile.After;
            if (incoming.sqrMagnitude < 0.5f) incoming = outgoing;
            if (outgoing.sqrMagnitude < 0.5f) outgoing = incoming;
            Vector2 along = incoming + outgoing;
            along = along.sqrMagnitude > 0.0001f ? along.normalized : outgoing;

            // Widen the corner so the strip keeps its width through a bend.
            var right = new Vector2(along.y, -along.x);
            float mitre = Mathf.Min(LongestMitre, 1f / Mathf.Max(0.01f, Vector2.Dot(along, outgoing)));
            Vector2 centre = points[i] + right * (profile.Offset * mitre);
            Vector2 top = right * (profile.HalfWidth * mitre);
            Vector2 foot = right * ((profile.HalfWidth + profile.Slope) * mitre);
            float ground = profile.Ground?.Invoke(points[i].x, points[i].y) ?? 0f;

            return new Section
            {
                FootLeft = Lift(centre - foot, ground + profile.Bottom),
                TopLeft = Lift(centre - top, ground + profile.Top),
                TopRight = Lift(centre + top, ground + profile.Top),
                FootRight = Lift(centre + foot, ground + profile.Bottom),
                V = v
            };
        }

        /// <summary>Returns the direction that the strip faces for the light: its own if none is given.</summary>
        static Vector3 AppendStrip(MeshBuffer mesh, Section from, Section to, Vector3 nearLeft, Vector3 farLeft, Vector3 farRight, Vector3 nearRight, float uLeft, float uRight, Vector3? light = null)
        {
            Vector3 normal = Vector3.Cross(farRight - nearLeft, nearRight - farLeft).normalized;
            // Still a little towards its own side, or it would count as turned over.
            if (light != null) normal = (light.Value * 8f + normal).normalized;
            int a = mesh.AddVertex(nearLeft, normal, new Vector2(uLeft, from.V));
            int b = mesh.AddVertex(farLeft, normal, new Vector2(uLeft, to.V));
            int c = mesh.AddVertex(farRight, normal, new Vector2(uRight, to.V));
            int d = mesh.AddVertex(nearRight, normal, new Vector2(uRight, from.V));
            mesh.AddTriangle(a, b, c);
            mesh.AddTriangle(a, c, d);
            return normal;
        }

        /// <summary>The same line with extra points where the land bends, so that a strip of this half width lies on the land.</summary>
        public static List<Vector2> AlongGround(IReadOnlyList<Vector2> line, Func<float, float, float> ground, float halfWidth)
        {
            const float step = 2f, tolerance = 0.015f;
            var points = new List<Vector2> { line[0] };
            for (int i = 1; i < line.Count; i++)
            {
                Vector2 from = line[i - 1], to = line[i];
                float length = (to - from).magnitude, afterCorner = Clearance(line, i - 1, halfWidth), beforeCorner = Clearance(line, i, halfWidth);
                int steps = Mathf.Max(1, Mathf.CeilToInt(length / step)), kept = 0;
                var heights = new float[steps + 1];
                for (int k = 0; k <= steps; k++)
                {
                    Vector2 p = Vector2.Lerp(from, to, (float)k / steps);
                    heights[k] = ground(p.x, p.y);
                }

                for (int k = 2; k <= steps; k++)
                {
                    float travelled = length * (k - 1) / steps;
                    if (travelled < afterCorner || length - travelled < beforeCorner || IsStraight(heights, kept, k, tolerance)) continue;
                    kept = k - 1;
                    points.Add(Vector2.Lerp(from, to, (float)kept / steps));
                }

                points.Add(to);
            }

            return points;
        }

        /// <summary>Metres next to a corner of the line where the inner edge of a strip is cut short. With a point in there it would run backwards.</summary>
        public static float Clearance(IReadOnlyList<Vector2> line, int corner, float halfWidth)
        {
            const float spare = 0.1f;
            if (corner == 0 || corner == line.Count - 1) return spare;

            float cosine = Vector2.Dot((line[corner] - line[corner - 1]).normalized, (line[corner + 1] - line[corner]).normalized);
            float tangentOfHalf = Mathf.Sqrt(Mathf.Max(0f, 1f - cosine) / Mathf.Max(0.01f, 1f + cosine));
            return halfWidth * tangentOfHalf + spare;
        }

        static bool IsStraight(float[] heights, int from, int to, float tolerance)
        {
            for (int i = from + 1; i < to; i++)
            {
                if (Mathf.Abs(heights[i] - Mathf.Lerp(heights[from], heights[to], (float)(i - from) / (to - from))) > tolerance) return false;
            }

            return true;
        }

        static List<Vector2> WithoutRepeats(IReadOnlyList<Vector2> line)
        {
            var points = new List<Vector2>();
            foreach (Vector2 point in line)
            {
                if (points.Count == 0 || (point - points[points.Count - 1]).sqrMagnitude > 0.01f) points.Add(point);
            }

            return points;
        }

        static Vector3 Lift(Vector2 point, float height) => new Vector3(point.x, height, point.y);
    }
}
