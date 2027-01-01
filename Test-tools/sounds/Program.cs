// Runs the sounds of the Unity project in a console program. compare.mjs, steps.mjs and mix.mjs compile and start it.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using Panwadi;
using UnityEngine;

static class Program
{
    // From very soft to far too loud, for the limiter.
    static readonly float[] Levels = { 0.01f, 0.1f, 0.2f, 0.3f, 0.4f, 0.5f, 0.6f, 0.8f, 1f, 1.5f, 2f };

    static int Main(string[] args)
    {
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        switch (args[0])
        {
            case "replay":
                Replay(new Village(args[1], int.Parse(args[2])), args[3], args[4]);
                return 0;
            case "steps":
                Steps(new Village(args[1], 1), args[2], args[3]);
                return 0;
            case "mix":
                return MixTest.Run(args[1], int.Parse(args[2]), float.Parse(args[3]), args.Length > 4 ? args[4] : "") ? 0 : 1;
            default:
                throw new ArgumentException(args[0]);
        }
    }

    /// <summary>Does what a file of compare.mjs says, frame by frame, and writes down what Unity is told to play.</summary>
    static void Replay(Village village, string script, string output)
    {
        using var steps = new BinaryReader(File.OpenRead(script));
        using var record = new BinaryWriter(File.Create(output));
        float Next() => (float)steps.ReadDouble();
        void Write(params float[] values)
        {
            foreach (float value in values) record.Write((double)value);
        }

        var begun = new List<float>();
        AudioSource.Started = (source, delay) => begun.AddRange(new float[] { Array.IndexOf(village.Clips, source.clip), source.volume, source.panStereo, ToneOf(source), source.pitch, delay });
        var placed = new Dictionary<int, Vehicle>();
        string[] kinds = Array.ConvertAll(village.Soundscape.engines, engine => engine.kind);
        Write(AudioManager.Headroom, Constant("Attack"), Constant("Release"), Levels.Length);
        foreach (float level in Levels) Write(level, Limited(level));

        while (steps.BaseStream.Position < steps.BaseStream.Length)
        {
            float seconds = Next();
            var state = (GameState)(int)Next();
            village.Sounds.IsOn = Next() > 0f;
            float east = Next(), north = Next();
            village.Player.transform.position = new Vector3(east, 0f, north);
            village.Camera.eulerAngles = new Vector3(10f, Next(), 0f);
            village.Day.Hour = Next();
            village.Day.Darkness = Next();
            village.Weather.Rain = Next();
            bool isLightning = Next() > 0f;
            float step = Next();
            bool isWritten = Next() > 0f;
            int vehicles = (int)Next();

            GameManager.Instance.SetState(state);
            // GameManager stops the time while the game is paused.
            Time.deltaTime = state == GameState.Paused ? 0f : seconds;
            foreach (AudioSource source in AudioSource.All) source.Pass(Time.deltaTime);
            if (vehicles >= 0) PlaceVehicles(vehicles);
            else if (Time.deltaTime > 0f) village.Traffic.Update(seconds, village.Player.transform.position, village.Day.Darkness);
            if (isLightning) village.Weather.Strike();
            if (step >= 0f) village.Sounds.Step(step);
            village.Listen();

            Write(begun.Count / 6);
            Write(begun.ToArray());
            begun.Clear();
            if (!isWritten) continue;

            int playing = 0;
            foreach (AudioSource source in AudioSource.All) playing += source.isPlaying ? 1 : 0;
            Write(playing);
            foreach (string name in new[] { "Rain", "Insects", "Sparrows" }) Write(LoudnessOf(village.Source(name)));
            var voices = new List<Village.Voice>(village.Voices);
            Write(voices.Count);
            foreach (Village.Voice voice in voices)
            {
                Write(voice.Vehicle.Id, LoudnessOf(voice.Engine), voice.Engine.panStereo, ToneOf(voice.Engine), voice.Engine.pitch * EngineVoice.HeadStart,
                    LoudnessOf(voice.Tyres), voice.Tyres.panStereo, ToneOf(voice.Tyres), voice.Tyres.pitch);
            }
        }

        float Constant(string name) => (float)typeof(Limiter).GetField(name, BindingFlags.Static | BindingFlags.NonPublic).GetRawConstantValue();

        // What is left of a sound that stays equally loud.
        float Limited(float level)
        {
            var sound = new float[2 * AudioSettings.outputSampleRate];
            for (int i = 0; i < sound.Length; i++) sound[i] = level;
            village.Limit(sound, 1);
            return sound[sound.Length - 1];
        }

        // Vehicles that the script moves by hand. Each one keeps its number. All have the shape of the same car, because nobody hears that.
        void PlaceVehicles(int count)
        {
            village.Traffic.Vehicles.Clear();
            for (int i = 0; i < count; i++)
            {
                int id = (int)Next(), kind = (int)Next();
                if (!placed.TryGetValue(id, out Vehicle vehicle)) placed.Add(id, vehicle = new Vehicle(kinds[kind], village.Traffic.ModelOf("suv", 0.5f), null, village.Traffic.Routes[0], 100f, id, new Dice(id)));
                float east = Next(), north = Next();
                vehicle.Position = new Vector3(east, 0f, north);
                vehicle.Speed = Next();
                vehicle.Acceleration = Next();
                vehicle.Colour = (int)Next();
                village.Traffic.Vehicles.Add(vehicle);
            }
        }
    }

    static float LoudnessOf(AudioSource source) => source.isPlaying ? source.volume : 0f;

    static float ToneOf(AudioSource source) => source.gameObject.GetComponent<AudioLowPassFilter>().cutoffFrequency;

    /// <summary>Moves the shoes as a file of steps.mjs says, and writes down in which frames a step sounds.</summary>
    static void Steps(Village village, string script, string output)
    {
        using var frames = new BinaryReader(File.OpenRead(script));
        using var record = new BinaryWriter(File.Create(output));
        float Next() => (float)frames.ReadDouble();
        Vector3 Place() => new Vector3(Next(), Next(), Next());

        Transform[] bones = Array.ConvertAll(new[] { "leftAnkle", "leftToes", "rightAnkle", "rightToes" }, name => new GameObject(name).transform);
        var steps = village.Player.gameObject.AddComponent<Footsteps>();
        Village.Set(steps, ("player", village.Player), ("sounds", village.Sounds));
        foreach (Transform bone in bones) Village.Set(steps, (bone.name, bone));
        Action watch = Village.LateUpdateOf(steps);
        GameManager.Instance.SetState(GameState.Exploring);

        int heard = 0;
        AudioSource.Started = (source, delay) => heard += source.clip.name.StartsWith("step_") ? 1 : 0;
        while (frames.BaseStream.Position < frames.BaseStream.Length)
        {
            Time.deltaTime = Next();
            foreach (AudioSource source in AudioSource.All) source.Pass(Time.deltaTime);
            Physics.Ground = Next();
            village.Player.transform.position = Place();
            village.Player.Speed = Next();
            foreach (Transform bone in bones) bone.position = Place();
            heard = 0;
            watch();
            village.Listen();
            record.Write((double)heard);
        }
    }
}
