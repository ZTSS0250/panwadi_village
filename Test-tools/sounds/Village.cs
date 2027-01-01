// The village scene without pictures: the traffic and the sounds of the game. The hour, the weather and the player are set by hand.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using Panwadi;
using UnityEngine;

sealed class Village
{
    const BindingFlags Hidden = BindingFlags.Instance | BindingFlags.NonPublic;

    /// <summary>The parts of the map file that traffic and sounds need.</summary>
    sealed class MapFile
    {
        public sealed class Building
        {
            public float[] points = null;
        }

        public sealed class Temple
        {
            public string kind = null;
            public float x = 0f, z = 0f;
        }

        public TrafficPlan traffic = null;
        public float[] trees = null;
        public Building[] buildings = null;
        public Temple[] temples = null;
    }

    /// <summary>A vehicle that is heard, with the sources of its engine and its tyres.</summary>
    public readonly struct Voice
    {
        public readonly Vehicle Vehicle;
        public readonly AudioSource Engine, Tyres;

        public Voice(EngineVoice voice)
        {
            Vehicle = voice.Vehicle;
            Engine = Get<AudioSource>(voice, "engineSource");
            Tyres = Get<AudioSource>(voice, "tyresSource");
        }
    }

    public readonly Traffic Traffic;
    public readonly AudioManager Sounds = new GameObject("Sounds").AddComponent<AudioManager>();
    public readonly DayCycle Day = new GameObject("DayCycle").AddComponent<DayCycle>();
    public readonly WeatherController Weather = new GameObject("Weather").AddComponent<WeatherController>();
    public readonly PlayerController Player = new GameObject("Player").AddComponent<PlayerController>();
    public readonly Transform Camera = new GameObject("Main Camera").transform;
    /// <summary>All recordings, sorted by name.</summary>
    public readonly AudioClip[] Clips;
    /// <summary>What the limiter does with everything before it reaches the loudspeaker: samples, and how many channels they have.</summary>
    public readonly Action<float[], int> Limit;

    readonly Action listen;
    readonly EngineVoice[] voices;

    /// <param name="spoil">A last chance to change a recording before the scene starts.</param>
    public Village(string project, int seed, Action<AudioClip[]> spoil = null)
    {
        // The sources of the last village.
        AudioSource.All.Clear();
        string assets = Path.Combine(project, "Assets");
        var map = JsonUtility.FromJson<MapFile>(File.ReadAllText(Path.Combine(assets, "Maps/panwadi_map.json")));
        VehicleModel[] models = Files("Models/Vehicles", "*.bytes").Select(file => VehicleModel.Read(File.ReadAllBytes(file), out _)).ToArray();
        Traffic = new Traffic(map.traffic, models, (east, north) => 0f, new Dice(seed));
        Clips = Files("Audio", "*.wav").Select(Read).ToArray();
        spoil?.Invoke(Clips);

        // As the map builder does it.
        var spots = new GameObject("PanwadiMap").AddComponent<SoundSpots>();
        spots.SetUp(
            Enumerable.Range(0, map.trees.Length / 4).Select(i => new Vector2(map.trees[i * 4], map.trees[i * 4 + 1])).ToArray(),
            map.buildings.Select(building => MiddleOf(building.points)).ToArray(),
            map.temples.Where(temple => temple.kind != "wayside").Select(temple => new Vector2(temple.x, temple.z)).ToArray());

        // As SoundAssets and SoundBuilder do it.
        Sounds.SetUp(Clips.GroupBy(clip => clip.name.Substring(0, clip.name.LastIndexOf('_'))).Select(cuts => new Recording { name = cuts.Key, cuts = cuts.ToArray() }).ToArray());
        var vehicles = new GameObject("Vehicles").AddComponent<VehicleManager>();
        vehicles.Traffic = Traffic;
        Set(Sounds, ("settings", new TextAsset { text = File.ReadAllText(Path.Combine(assets, "Settings/soundscape.json")) }), ("spots", spots),
            ("player", Player.transform), ("cameraTransform", Camera), ("day", Day), ("weather", Weather), ("vehicles", vehicles));

        UnityEngine.Random.Seed(seed);
        Call(Sounds, "Awake");
        Call(Sounds, "Start");
        var limiter = Camera.gameObject.AddComponent<Limiter>();
        Call(limiter, "Awake");
        Limit = (Action<float[], int>)typeof(Limiter).GetMethod("OnAudioFilterRead", Hidden).CreateDelegate(typeof(Action<float[], int>), limiter);
        voices = Get<EngineVoice[]>(Sounds, "voices");
        listen = LateUpdateOf(Sounds);

        string[] Files(string folder, string pattern) => Directory.GetFiles(Path.Combine(assets, folder), pattern).OrderBy(name => name, StringComparer.Ordinal).ToArray();

        void Call(MonoBehaviour script, string method)
        {
            try
            {
                script.GetType().GetMethod(method, Hidden).Invoke(script, null);
            }
            catch (TargetInvocationException problem)
            {
                throw problem.InnerException;
            }
        }
    }

    public IEnumerable<Voice> Voices => voices.Where(voice => voice.Vehicle != null).Select(voice => new Voice(voice));

    public Soundscape Soundscape => Get<Soundscape>(Sounds, "soundscape");

    public AudioSource Source(string name) => AudioSource.All.Find(source => source.name == name);

    /// <summary>What Unity does at the end of each frame.</summary>
    public void Listen() => listen();

    public static Action LateUpdateOf(MonoBehaviour script) => (Action)script.GetType().GetMethod("LateUpdate", Hidden).CreateDelegate(typeof(Action), script);

    public static T Get<T>(object owner, string field) => (T)owner.GetType().GetField(field, Hidden).GetValue(owner);

    public static void Set(object owner, params (string field, object value)[] fields)
    {
        foreach ((string field, object value) in fields) owner.GetType().GetField(field, Hidden).SetValue(owner, value);
    }

    /// <summary>Of a file with one channel, as tools/sounds.mjs of the preview writes it.</summary>
    static AudioClip Read(string path)
    {
        byte[] file = File.ReadAllBytes(path);
        const int header = 44;
        if (BitConverter.ToInt16(file, 22) != 1 || BitConverter.ToInt32(file, 40) != file.Length - header) throw new InvalidDataException(path);

        var samples = new float[(file.Length - header) / 2];
        for (int i = 0; i < samples.Length; i++) samples[i] = BitConverter.ToInt16(file, header + 2 * i) / 32768f;
        return new AudioClip(Path.GetFileNameWithoutExtension(path), samples, BitConverter.ToInt32(file, 24));
    }

    static Vector2 MiddleOf(float[] outline)
    {
        var sum = new Vector2(0f, 0f);
        for (int i = 0; i < outline.Length; i += 2) sum += new Vector2(outline[i], outline[i + 1]);
        return sum / (outline.Length / 2);
    }
}

/// <summary>The same numbers as "random" in the tests of the preview.</summary>
sealed class Dice : System.Random
{
    long state;

    public Dice(int seed) => state = seed * 7919L + 1L;

    protected override double Sample()
    {
        state = state * 16807L % 2147483647L;
        return state / 2147483647.0;
    }
}
