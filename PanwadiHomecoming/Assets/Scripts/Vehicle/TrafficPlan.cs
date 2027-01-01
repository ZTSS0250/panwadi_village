using System;
using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// The ways that vehicles take, where they have to wait for each other, and which vehicles are parked where. The roads are those of the map.
    /// Which vehicles pass, how often and where they are parked is invented.
    /// Created by "Panwadi > Rebuild Map From Data"; change Tools/map/village.json instead of this asset. Field names must match Tools/map/build-map.mjs.
    /// </summary>
    public sealed class TrafficPlan : ScriptableObject
    {
        /// <summary>One way from an edge of the map to another. All its distances are metres from its start.</summary>
        [Serializable]
        public sealed class Route
        {
            public string name;
            [Tooltip("Seconds between two vehicles by day.")]
            public float every;
            public string[] kinds;
            [Tooltip("How often each of the kinds passes, compared with the others.")]
            public float[] shares;
            [Tooltip("In the fast lane of the highway.")]
            public bool isFast;
            [Tooltip("Where the front of a bus stops for its passengers, and for how many seconds. -1 if nobody stops.")]
            public float halt;
            public float haltSeconds;
            /// <summary>The line that the middle of a vehicle follows: metres east and metres north for each point.</summary>
            public float[] points;
            /// <summary>For each point the usual speed from there on, in metres per second.</summary>
            public float[] limits;
            /// <summary>How many metres a vehicle can move over to the left: one number for every TrafficRoute.RoomEvery metres.</summary>
            public float[] room;
            /// <summary>In the order in which one comes to them. They do not overlap.</summary>
            public Wait[] waits;
        }

        /// <summary>The part of a route that lies in a narrow place.</summary>
        [Serializable]
        public sealed class Wait
        {
            /// <summary>Number of the place in "narrows".</summary>
            public int zone;
            public float from;
            public float to;
        }

        /// <summary>A place where vehicles that come towards each other cannot pass.</summary>
        [Serializable]
        public sealed class Narrow
        {
            /// <summary>Two numbers for each pair of routes that must not be in it at the same time.</summary>
            public int[] conflicts;
        }

        /// <summary>A smaller road runs into a bigger one. Whoever comes on the bigger road goes first.</summary>
        [Serializable]
        public sealed class Join
        {
            /// <summary>The route that has to wait, and the one that goes first.</summary>
            public int route;
            public int other;
            /// <summary>Where the first one waits, and where the two meet on the other one.</summary>
            public float stop;
            public float at;
        }

        [Serializable]
        public sealed class Parked
        {
            public string kind;
            [Tooltip("Metres east (x) and north (z) of the map origin.")]
            public float x;
            public float z;
            [Tooltip("Degrees clockwise from north.")]
            public float heading;
        }

        public Route[] routes;
        public Narrow[] narrows;
        public Join[] joins;
        public Parked[] parked;
    }
}
