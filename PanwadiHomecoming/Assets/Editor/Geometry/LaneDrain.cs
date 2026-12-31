using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// The open drain on the right side of a paved lane, as drawn in road_lane.png. Like the paving it is a guess. Where another way joins the lane or a house stands in it, it runs on below the ground.
    /// Stone slabs lie over its ends and before the doors.
    /// </summary>
    sealed class LaneDrain
    {
        /// <summary>Where it is in the picture, as shares of the width of the lane. The strip that shows it reaches from "StripStart" to the right edge.</summary>
        public const float StripStart = 0.8f;
        public const float Middle = 0.844f;

        readonly List<Vector2> line;
        readonly float width;
        readonly List<(float from, float to)> openParts = new List<(float, float)>();

        /// <summary>Stone slabs: the middle of each in metres along the lane, and half its length in that direction.</summary>
        public readonly List<(float along, float half)> Slabs = new List<(float, float)>();

        /// <param name="slope">How far the sloping sides of the lane reach beyond its width.</param>
        public LaneDrain(List<(List<Vector2> line, float width)> ways, int number, House[] houses, float slope)
        {
            const float step = 0.5f, shortest = 3f, fromEnd = 0.7f, endSlab = 0.3f;
            (line, width) = ways[number];
            float length = MapLine.Length(line), start = -1f;
            for (float along = fromEnd; along < length + step; along += step)
            {
                bool isOpen = along <= length - fromEnd && IsFree(Spot(along, out _));
                if (isOpen && start < 0f) start = along;
                if (isOpen || start < 0f) continue;

                start = OutOfBend(start, slope, 1f);
                float end = OutOfBend(along - step, slope, -1f);
                if (end - start >= shortest)
                {
                    openParts.Add((start, end));
                    Slabs.Add((start + endSlab * 0.6f, endSlab));
                    Slabs.Add((end - endSlab * 0.6f, endSlab));
                }

                start = -1f;
            }

            foreach (House house in houses) AddSlabBefore(house);

            bool IsFree(Vector2 spot)
            {
                const float fromWay = 0.25f, fromWall = 0.15f;
                for (int i = 0; i < ways.Count; i++)
                {
                    if (i != number && MapLine.Distance(ways[i].line, spot, out _) < ways[i].width * 0.5f + fromWay) return false;
                }

                foreach (House house in houses)
                {
                    if ((house.Frame.Centre - spot).magnitude > house.Frame.HalfLength + house.Frame.HalfWidth + 1f) continue;
                    if (Polygon.Contains(house.Outline, spot) || (Polygon.Nearest(house.Outline, spot) - spot).magnitude < fromWall) return false;
                }

                return true;
            }
        }

        /// <summary>Whether the drain can be seen so many metres along the lane.</summary>
        public bool IsOpen(float along) => openParts.Exists(part => along > part.from && along < part.to);

        /// <summary>The line of the lane with a point at each end of the open parts.</summary>
        public List<Vector2> LineWithEnds()
        {
            List<Vector2> points = line;
            foreach ((float from, float to) in openParts) points = MapLine.WithPoint(MapLine.WithPoint(points, from), to);
            return points;
        }

        /// <summary>The middle of the drain so many metres along the lane.</summary>
        public Vector2 Spot(float along, out Vector2 direction)
        {
            Vector2 spot = MapLine.PointAfter(line, along, out direction);
            return spot + new Vector2(direction.y, -direction.x) * ((Middle - 0.5f) * width);
        }

        /// <summary>A place along the lane that is not right before or after a bend, but may be the bend itself. It only moves forward (direction 1) or back (-1).</summary>
        float OutOfBend(float along, float slope, float direction)
        {
            var bends = new List<(float at, float clearance)>();
            float travelled = 0f;
            for (int i = 1; i < line.Count - 1; i++)
            {
                travelled += (line[i] - line[i - 1]).magnitude;
                bends.Add((travelled, RibbonMesh.Clearance(line, i, width * 0.5f + slope)));
            }

            if (direction < 0f) bends.Reverse();
            foreach ((float at, float clearance) in bends)
            {
                float beyond = (along - at) * direction;
                if (beyond > -clearance && beyond < clearance) along = beyond <= 0f ? at : at + clearance * direction;
            }

            return along;
        }

        void AddSlabBefore(House house)
        {
            const float doorSlab = 0.5f, farthest = 2.5f, fromOthers = 1.2f;
            if (house.Front < 0 || MapLine.Distance(line, house.Doorway, out float along) > width * 0.5f + farthest || !IsOpen(along) || Slabs.Exists(slab => Mathf.Abs(slab.along - along) < fromOthers)) return;

            Vector2 spot = Spot(along, out _);
            // On the other side of the lane nobody has to step over the drain.
            if (Vector2.Dot(house.Outwards(house.Front), (spot - house.Doorway).normalized) > 0.7f && (spot - house.Doorway).magnitude < (MapLine.PointAfter(line, along, out _) - house.Doorway).magnitude) Slabs.Add((along, doorSlab));
        }
    }
}
