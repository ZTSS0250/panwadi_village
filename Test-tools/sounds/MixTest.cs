// Mixes the real recordings the way Unity is told to play them, and measures how loud everything is together. mix.mjs compiles and starts it.
using System;
using System.Linq;
using Panwadi;
using UnityEngine;

/// <summary>Where the player is and what goes on around him.</summary>
sealed class SoundScene
{
    public string Name;
    /// <summary>Metres on the map.</summary>
    public float East, North;
    /// <summary>Instead of a place on the map: so many metres to the left of the middle of the highway.</summary>
    public float BesideHighway = float.NaN;
    public float Hour = 12f, Darkness, Rain;
    /// <summary>How fast he walks on the spot, in metres per second.</summary>
    public float Speed;
    /// <summary>Not a usual moment, but the loudest that can happen.</summary>
    public bool IsExtreme;
}

static class MixTest
{
    // Samples per second.
    const int Rate = AudioSettings.outputSampleRate;
    // Pictures per second.
    const float Frames = 30f;
    // Seconds.
    const float WarmUp = 5f;
    // Seconds between two flashes of lightning, as in WeatherController.cs, but each time the shortest.
    const float Lightning = 14f;
    // How often a shoe touches the ground: about 1.3 metres are between two steps.
    const float StepLength = 1.3f;
    // A sample above 1 is cut off. When it happens this rarely, nobody hears it.
    const double Tolerable = 1e-5;

    static readonly SoundScene[] Scenes =
    {
        new SoundScene { Name = "Fields, by day", East = -900f, North = -600f, Speed = 1.4f },
        new SoundScene { Name = "Fields, at night", East = -900f, North = -600f, Hour = 22f, Darkness = 1f, Speed = 1.4f },
        new SoundScene { Name = "Among the houses, morning", East = -400f, North = 60f, Hour = 7f, Speed = 1.4f },
        new SoundScene { Name = "Beside a temple, morning", East = 41.7f, North = 121f, Hour = 6.5f, Darkness = 0.3f },
        new SoundScene { Name = "Bus stop, running in heavy rain", East = -464f, North = 158f, Rain = 1f, Speed = 4.5f },
        new SoundScene { Name = "3 m beside the highway", BesideHighway = 8f },
        new SoundScene { Name = "3 m beside the highway, thunderstorm at night", BesideHighway = 8f, Hour = 22f, Darkness = 1f, Rain = 1f, Speed = 4.5f },
        new SoundScene { Name = "He stands in the way on the highway", BesideHighway = 1.8f, IsExtreme = true },
        new SoundScene { Name = "He stands in the way in a thunderstorm", BesideHighway = 1.8f, Rain = 1f, IsExtreme = true }
    };

    /// <returns>Whether nothing is cut off, except for rare moments.</returns>
    public static bool Run(string project, int seed, float minutes, string part)
    {
        bool isFine = true;
        Console.WriteLine($"{"",-46} loudness  loudest 0.1 s  highest peak  cut off      sources  at once");
        foreach (SoundScene scene in Scenes.Where(scene => scene.Name.Contains(part))) isFine &= Listen(new Village(project, seed), scene, minutes);
        Console.WriteLine(isFine ? "Nothing is cut off, except for rare moments." : "FAILED: the sum is too high.");
        return isFine;
    }

    static bool Listen(Village village, SoundScene scene, float minutes)
    {
        PlacePlayer(village, scene);
        village.Day.Hour = scene.Hour;
        village.Day.Darkness = scene.Darkness;
        village.Weather.Rain = scene.Rain;
        GameManager.Instance.SetState(GameState.Exploring);
        Time.deltaTime = 1f / Frames;

        const int count = (int)(Rate / Frames);
        double[] left = new double[count], right = new double[count];
        var both = new float[2 * count];
        double power = 0.0, block = 0.0, loudestBlock = 0.0, peak = 0.0;
        long samples = 0, cut = 0, wasted = 0;
        int most = 0, mostShots = 0;
        AudioSource[] shots = AudioSource.All.Where(source => source.name.StartsWith("Shot_")).ToArray();
        float untilLightning = Lightning, untilStep = 0f;
        for (int frame = 0; frame < minutes * 60f * Frames; frame++)
        {
            village.Traffic.Update(Time.deltaTime, village.Player.transform.position, scene.Darkness);
            long memory = GC.GetAllocatedBytesForCurrentThread();
            untilLightning -= Time.deltaTime;
            if (scene.Rain > 0.9f && untilLightning <= 0f)
            {
                untilLightning = Lightning;
                village.Weather.Strike();
            }

            untilStep -= Time.deltaTime * scene.Speed;
            if (scene.Speed > 0f && untilStep <= 0f)
            {
                untilStep += StepLength;
                village.Sounds.Step(scene.Speed);
            }

            village.Listen();
            long taken = GC.GetAllocatedBytesForCurrentThread() - memory;

            Array.Clear(left, 0, count);
            Array.Clear(right, 0, count);
            foreach (AudioSource source in AudioSource.All) source.Mix(left, right, count, Rate);
            for (int i = 0; i < count; i++) (both[2 * i], both[2 * i + 1]) = ((float)left[i], (float)right[i]);
            memory = GC.GetAllocatedBytesForCurrentThread();
            village.Limit(both, 2);
            taken += GC.GetAllocatedBytesForCurrentThread() - memory;
            // Some things are made when they are needed for the first time.
            if (frame > WarmUp * Frames) wasted += taken;

            most = Math.Max(most, AudioSource.All.Count(source => source.isPlaying));
            mostShots = Math.Max(mostShots, shots.Count(source => source.isPlaying));
            foreach (double sample in both)
            {
                block += sample * sample;
                peak = Math.Max(peak, Math.Abs(sample));
                if (Math.Abs(sample) > 1.0) cut++;
            }

            samples += 2 * count;
            if (frame % 3 < 2) continue;
            power += block;
            loudestBlock = Math.Max(loudestBlock, block / (6 * count));
            block = 0.0;
        }

        double share = (double)cut / samples;
        Console.WriteLine($"{scene.Name,-46} {InDecibels(power / samples),5:0.0} dB {InDecibels(loudestBlock),8:0.0} dB {peak,13:0.00} {share * 100.0,11:0.0000} % {most,7} {mostShots,7}{(scene.IsExtreme ? "  (not usual)" : "")}{(wasted > 0 ? $"  {wasted} bytes of memory" : "")}");
        GameManager.Instance.SetState(GameState.MainMenu);
        return (scene.IsExtreme || share < Tolerable) && wasted == 0;
    }

    static double InDecibels(double power) => 10.0 * Math.Log10(Math.Max(1e-9, power));

    static void PlacePlayer(Village village, SoundScene scene)
    {
        var spot = new Vector2(scene.East, scene.North);
        if (!float.IsNaN(scene.BesideHighway))
        {
            TrafficRoute highway = village.Traffic.Routes.First(route => route.IsHighway(route.Length / 2f));
            spot = highway.Place(highway.Length / 2f, scene.BesideHighway, out _);
        }

        village.Player.transform.position = new Vector3(spot.x, 0f, spot.y);
        village.Camera.eulerAngles = new Vector3(10f, 40f, 0f);
    }
}
