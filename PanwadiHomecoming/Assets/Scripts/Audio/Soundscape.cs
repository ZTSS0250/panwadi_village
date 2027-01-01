using System;
using UnityEngine;

namespace Panwadi
{
    /// <summary>All recordings of one sound. Each time one of them is chosen.</summary>
    [Serializable]
    public sealed class Recording
    {
        public string name;
        public AudioClip[] cuts;
    }

    /// <summary>How loud everything is and how often it sounds, read from Assets/Settings/soundscape.json. The phone preview reads the same file.</summary>
    [Serializable]
    public sealed class Soundscape
    {
        /// <summary>One kind of vehicle.</summary>
        [Serializable]
        public sealed class Engine
        {
            /// <summary>motorcycle, scooter, auto, hatchback, suv, tractor, truck or bus.</summary>
            public string kind;
            /// <summary>Names of the recordings of its engine and of its horn.</summary>
            public string sound, horn;
            /// <summary>How many times faster than recorded the engine runs when it idles, and at the end of each gear.</summary>
            public float idle, most;
            /// <summary>Metres per second at which each gear ends.</summary>
            public float[] gears;
            /// <summary>Loudness of the engine and of the tyres.</summary>
            public float loud, tyres;
            /// <summary>The highest tones that come through the bonnet, in hertz.</summary>
            public float muffled;
        }

        /// <summary>A bird, a dog or a bell that sounds now and then.</summary>
        [Serializable]
        public sealed class Call
        {
            /// <summary>Name of the recordings.</summary>
            public string sound;
            /// <summary>Where it comes from: trees, houses or temples.</summary>
            public string at;
            /// <summary>From and to: hours of the day, seconds between two calls, and metres from the player.</summary>
            public float[] hours, every, away;
            public float loud;
            /// <summary>It sounds up to so many times in a row, with about so many seconds in between.</summary>
            public int most;
            public float pause;
            public bool inRain;
        }

        /// <summary>Loudness of everything together, and of its parts.</summary>
        public float loud, rain, insects, sparrows, thunder, steps;
        /// <summary>Metres at which the last sound is lost, and up to which vehicles and calls keep their full loudness.</summary>
        public float farthest, engineReach, callReach;
        /// <summary>From and to: seconds between two horns.</summary>
        public float[] hornEvery;
        public Engine[] engines;
        public Call[] calls;

        public static Soundscape Read(TextAsset file) => JsonUtility.FromJson<Soundscape>(file.text);
    }
}
