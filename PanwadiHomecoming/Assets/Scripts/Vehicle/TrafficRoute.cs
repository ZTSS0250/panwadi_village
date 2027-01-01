using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// The line of one route, with a sample every metre. "At" is always how many metres something is from the start of it,
    /// "sideways" how many it is to the left of the line. On the map x is east and y is north.
    /// </summary>
    public sealed class TrafficRoute
    {
        /// <summary>For so many metres there is one number in "room" of the plan. Keep in step with Tools/map/traffic.mjs.</summary>
        public const int RoomEvery = 4;

        // Where one drives faster than this, in metres per second, there is a second lane.
        const float HighwayLimit = 15f;
        // Times the usual speed.
        const float FastLane = 1.25f;
        // What is comfortable in a bend, in metres per second squared.
        const float SidewaysPull = 2f;
        // The slope across the road is measured so many metres to the left and to the right, and is never steeper than this.
        const float SlopeReach = 0.7f, SteepestTilt = 0.12f;

        /// <summary>A place where this route runs into a bigger road.</summary>
        public readonly struct Joining
        {
            /// <summary>The route that goes first, and where the two meet on it.</summary>
            public readonly int Other;
            public readonly float At;
            /// <summary>Where one waits, and the last place where one can still stop before the other line.</summary>
            public readonly float Stop, Meets;

            public Joining(TrafficPlan.Join join, float stop)
            {
                Other = join.other;
                At = join.at;
                Stop = stop;
                Meets = join.stop;
            }
        }

        public readonly TrafficPlan.Route Plan;
        /// <summary>Its number in the plan.</summary>
        public readonly int Index;
        /// <summary>Metres from the first sample to the last.</summary>
        public readonly int Length;
        /// <summary>Samples of the line, and how fast one drives there, in metres per second.</summary>
        public readonly Vector2[] Spots;
        public readonly float[] Speeds;
        /// <summary>Where it leaves the highway for a smaller road. Infinite if it does not.</summary>
        public readonly float Exit;
        public readonly Joining[] Joins;
        /// <summary>For each narrow place: up to where there is room behind it, before one may have to wait again.</summary>
        public readonly float[] RoomUntil;

        /// <summary>Seconds until the next vehicle comes, and that vehicle, once it is ready.</summary>
        public float NextIn;
        public Vehicle Next;

        readonly float[] limits;
        // The road in the middle of the line, and how much it rises to the left for each metre.
        readonly float[] heights;
        readonly float[] tilts;

        public TrafficRoute(TrafficPlan plan, int index, Func<float, float, float> roadHeight)
        {
            Index = index;
            Plan = plan.routes[index];
            Sample(out Spots, out limits);
            Length = Spots.Length - 1;
            Exit = FindExit();
            Speeds = SlowInBends();
            Joins = FindJoins(plan.joins);
            RoomUntil = FindRoom();
            heights = new float[Spots.Length];
            tilts = new float[Spots.Length];
            Measure(roadHeight);
        }

        /// <summary>How many metres one can move over to the left everywhere between two places. A look at both ends alone would miss a tree in between.</summary>
        public float RoomBetween(float from, float to)
        {
            float least = float.PositiveInfinity;
            for (int i = CellOf(from); i <= CellOf(to); i++) least = Mathf.Min(least, Plan.room[i]);
            return least;
        }

        public bool IsHighway(float at) => limits[Mathf.Clamp(Mathf.RoundToInt(at), 0, Length)] > HighwayLimit;

        public float SpeedAt(float at) => ValueAt(Speeds, at);

        public float HeightAt(float at) => ValueAt(heights, at);

        /// <summary>How much the road rises to the left for each metre.</summary>
        public float TiltAt(float at) => ValueAt(tilts, at);

        /// <summary>A spot on the map, and the way that the line goes there. Beyond both ends the line goes straight on.</summary>
        public Vector2 Place(float at, float sideways, out Vector2 ahead)
        {
            int i = Mathf.Clamp(Mathf.FloorToInt(at), 0, Length - 1);
            Vector2 step = Spots[i + 1] - Spots[i];
            ahead = step.normalized;
            return Spots[i] + step * (at - i) + LeftOf(ahead) * sideways;
        }

        /// <summary>Where a spot lies beside the part of the line between two distances. False if it lies before or behind that part.</summary>
        public bool Find(Vector2 spot, float from, float to, out float at, out float sideways)
        {
            int first = Mathf.Clamp(Mathf.FloorToInt(from), 0, Length), last = Mathf.Clamp(Mathf.CeilToInt(to), 0, Length), nearest = first;
            float best = float.PositiveInfinity;
            for (int i = first; i <= last; i += 4)
            {
                float away = (Spots[i] - spot).sqrMagnitude;
                if (away >= best) continue;
                best = away;
                nearest = i;
            }

            // Goes on for as long as it gets nearer.
            for (int i = Mathf.Max(first, nearest - 3); i <= Mathf.Min(last, nearest + 3); i++)
            {
                float away = (Spots[i] - spot).sqrMagnitude;
                if (away >= best) continue;
                best = away;
                nearest = i;
            }

            Vector2 beside = spot - Place(nearest, 0f, out Vector2 way);
            float ahead = Vector2.Dot(beside, way);
            at = nearest + ahead;
            sideways = Vector2.Dot(beside, LeftOf(way));
            return at > from - 1f && at < to + 1f;
        }

        /// <summary>Which of the waits of this route lies in a narrow place, or -1.</summary>
        public int WaitIn(int zone)
        {
            for (int i = 0; i < Plan.waits.Length; i++)
            {
                if (Plan.waits[i].zone == zone) return i;
            }

            return -1;
        }

        static Vector2 LeftOf(Vector2 way) => new Vector2(-way.y, way.x);

        int CellOf(float at) => Mathf.Clamp(Mathf.FloorToInt(at / RoomEvery), 0, Plan.room.Length - 1);

        float ValueAt(float[] values, float at)
        {
            int i = Mathf.Clamp(Mathf.FloorToInt(at), 0, Length - 1);
            return Mathf.Lerp(values[i], values[i + 1], at - i);
        }

        void Sample(out Vector2[] spots, out float[] speeds)
        {
            var line = new List<Vector2>();
            var usual = new List<float>();
            // Many short pieces add up, so a float would not be exact enough.
            double travelled = 0.0;
            for (int i = 1; i < Plan.limits.Length; i++)
            {
                Vector2 a = Corner(i - 1), b = Corner(i);
                float length = Vector2.Distance(a, b);
                for (int at = line.Count; at < travelled + length; at++)
                {
                    line.Add(Vector2.Lerp(a, b, (float)((at - travelled) / length)));
                    usual.Add(Plan.limits[i - 1]);
                }

                travelled += length;
            }

            spots = line.ToArray();
            speeds = usual.ToArray();
        }

        Vector2 Corner(int i) => new Vector2(Plan.points[2 * i], Plan.points[2 * i + 1]);

        float FindExit()
        {
            for (int i = 1; i <= Length; i++)
            {
                if (limits[i] <= HighwayLimit && limits[i - 1] > HighwayLimit) return i;
            }

            return float.PositiveInfinity;
        }

        /// <summary>Slower in bends, and braking in time before them.</summary>
        float[] SlowInBends()
        {
            const int arm = 4;
            float[] speeds = Array.ConvertAll(limits, limit => Plan.isFast ? limit * FastLane : limit);
            for (int i = arm; i <= Length - arm; i++)
            {
                Vector2 before = Spots[i] - Spots[i - arm], after = Spots[i + arm] - Spots[i];
                float turn = Mathf.Abs(Mathf.Atan2(before.x * after.y - before.y * after.x, Vector2.Dot(before, after)));
                if (turn > 0.01f) speeds[i] = Mathf.Min(speeds[i], Mathf.Sqrt(SidewaysPull * arm / turn));
            }

            for (int i = Length - 1; i >= 0; i--) speeds[i] = Mathf.Min(speeds[i], Mathf.Sqrt(speeds[i + 1] * speeds[i + 1] + 2f * Driver.Braking));
            return speeds;
        }

        Joining[] FindJoins(TrafficPlan.Join[] all)
        {
            var joins = new List<Joining>();
            foreach (TrafficPlan.Join join in all)
            {
                if (join.route != Index) continue;

                // Who has to give way waits before a narrow place, not in it.
                TrafficPlan.Wait inside = Array.Find(Plan.waits, wait => join.stop > wait.from && join.stop < wait.to);
                joins.Add(new Joining(join, inside == null ? join.stop : inside.from - 0.4f));
            }

            return joins.ToArray();
        }

        float[] FindRoom()
        {
            var until = new float[Plan.waits.Length];
            for (int i = 0; i < until.Length; i++)
            {
                until[i] = i + 1 < until.Length ? Plan.waits[i + 1].from : float.PositiveInfinity;
                foreach (Joining join in Joins)
                {
                    if (join.Stop > Plan.waits[i].to) until[i] = Mathf.Min(until[i], join.Stop);
                }
            }

            return until;
        }

        void Measure(Func<float, float, float> roadHeight)
        {
            for (int i = 0; i <= Length; i++)
            {
                Vector2 spot = Place(i, 0f, out Vector2 ahead), left = spot + LeftOf(ahead) * SlopeReach, right = spot - LeftOf(ahead) * SlopeReach;
                heights[i] = roadHeight(spot.x, spot.y);
                tilts[i] = Mathf.Clamp((roadHeight(left.x, left.y) - roadHeight(right.x, right.y)) / (2f * SlopeReach), -SteepestTilt, SteepestTilt);
            }
        }
    }
}
