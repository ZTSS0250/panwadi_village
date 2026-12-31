using System;
using UnityEngine;

namespace Panwadi
{
    /// <summary>How bright everything is at one moment, and in which colours. The colours hold linear light, so they can be mixed and added up.</summary>
    public struct DaylightLook
    {
        /// <summary>Light of the sun or the moon, and how strong it is.</summary>
        public Color Light;
        public float Strength;
        /// <summary>Light from the whole sky, and light that the ground throws back.</summary>
        public Color Above, Below;
        /// <summary>The sky from the horizon upwards. Everything far away fades into the first of these colours.</summary>
        public Color Haze, Low, High;
        /// <summary>Colour of the sky around the sun.</summary>
        public Color Glow;
        /// <summary>Metres at which the haze begins, and at which it hides everything.</summary>
        public float Clear, End;
        /// <summary>How clearly the stars show, 0 to 1.</summary>
        public float Stars;
        /// <summary>How far the lamps are turned up, 0 to 1.</summary>
        public float Lamps;

        public static DaylightLook Mix(in DaylightLook a, in DaylightLook b, float share) => new DaylightLook
        {
            Light = Color.Lerp(a.Light, b.Light, share),
            Strength = Mathf.Lerp(a.Strength, b.Strength, share),
            Above = Color.Lerp(a.Above, b.Above, share),
            Below = Color.Lerp(a.Below, b.Below, share),
            Haze = Color.Lerp(a.Haze, b.Haze, share),
            Low = Color.Lerp(a.Low, b.Low, share),
            High = Color.Lerp(a.High, b.High, share),
            Glow = Color.Lerp(a.Glow, b.Glow, share),
            Clear = Mathf.Lerp(a.Clear, b.Clear, share),
            End = Mathf.Lerp(a.End, b.End, share),
            Stars = Mathf.Lerp(a.Stars, b.Stars, share),
            Lamps = Mathf.Lerp(a.Lamps, b.Lamps, share)
        };
    }

    /// <summary>The course of a winter day, read from Assets/Settings/daylight.json. The phone preview reads the same file.</summary>
    [Serializable]
    public sealed class DaylightTable
    {
        /// <summary>The look at one hour, as it stands in the file. Colours are written like #ffd9a0.</summary>
        [Serializable]
        public sealed class Entry
        {
            public float hour;
            public string light;
            public float strength;
            public string above, below, haze, low, high, glow;
            public float clear, end, stars, lamps;
        }

        // Degrees, and the hour at which the sun stands highest.
        public float latitude, declination, noon;
        /// <summary>How many hours pass in one minute of play.</summary>
        public float hoursPerMinute, nightHoursPerMinute;
        public float nightFrom, nightTo;
        /// <summary>The hour at which the game starts.</summary>
        public float start;
        public Entry[] looks;

        DaylightLook[] mixable;

        public static DaylightTable Read(TextAsset file)
        {
            var table = JsonUtility.FromJson<DaylightTable>(file.text);
            table.mixable = Array.ConvertAll(table.looks, ToLook);
            return table;
        }

        /// <summary>The two entries around the hour, mixed. The last entry is midnight, so there is always a later one.</summary>
        public DaylightLook At(float hour)
        {
            int next = 1;
            while (next < looks.Length - 1 && looks[next].hour <= hour) next++;
            return DaylightLook.Mix(mixable[next - 1], mixable[next], Mathf.InverseLerp(looks[next - 1].hour, looks[next].hour, hour));
        }

        static DaylightLook ToLook(Entry entry) => new DaylightLook
        {
            Light = ToLinear(entry.light),
            Strength = entry.strength,
            Above = ToLinear(entry.above),
            Below = ToLinear(entry.below),
            Haze = ToLinear(entry.haze),
            Low = ToLinear(entry.low),
            High = ToLinear(entry.high),
            Glow = ToLinear(entry.glow),
            Clear = entry.clear,
            End = entry.end,
            Stars = entry.stars,
            Lamps = entry.lamps
        };

        static Color ToLinear(string text)
        {
            if (!ColorUtility.TryParseHtmlString(text, out Color color)) throw new FormatException($"The table of the daylight has an unknown colour: \"{text}\".");
            return color.linear;
        }
    }
}
