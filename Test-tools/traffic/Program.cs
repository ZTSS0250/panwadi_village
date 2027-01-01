// Runs the traffic of the Unity project in a console program. drive.mjs and compare.mjs compile and start it.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using Panwadi;
using UnityEngine;

static class Program
{
    /// <summary>The part of the map file that the traffic needs.</summary>
    sealed class MapFile
    {
        public TrafficPlan traffic = null;
    }

    static int Main(string[] args)
    {
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        TrafficPlan plan = JsonUtility.FromJson<MapFile>(File.ReadAllText(Path.Combine(args[1], "Assets/Maps/panwadi_map.json"))).traffic;
        byte[][] files = Directory.GetFiles(Path.Combine(args[1], "Assets/Models/Vehicles"), "*.bytes").OrderBy(name => name, StringComparer.Ordinal).Select(File.ReadAllBytes).ToArray();
        VehicleModel[] models = Array.ConvertAll(files, file => VehicleModel.Read(file, out _));

        switch (args[0])
        {
            case "drive":
                return Drive(plan, models, int.Parse(args[2]), int.Parse(args[3]), float.Parse(args[4]), float.Parse(args[5]));
            case "replay":
                Replay(new Traffic(plan, models, RoadHeight, new Dice(int.Parse(args[2]))), files, models, args[3], args[4]);
                return 0;
            default:
                throw new ArgumentException(args[0]);
        }
    }

    /// <summary>A land with hills, in places too steep for the slope across the road. The same as in compare.mjs.</summary>
    public static float RoadHeight(float east, float north) => 5f * Mathf.Sin(east / 40f) + 2f * Mathf.Cos(north / 55f);

    static int Drive(TrafficPlan plan, VehicleModel[] models, int first, int seeds, float minutes, float rate)
    {
        List<string> problems = DriveTest.ProblemsOf(plan);
        for (int seed = first; seed < first + seeds; seed++)
        {
            var test = new DriveTest(new Traffic(plan, models, RoadHeight, new Dice(seed)), 1f / rate);
            Console.WriteLine($"Seed {seed}");
            test.Run(minutes, seed == first);
            problems.AddRange(test.Problems.Select(problem => $"Seed {seed}: {problem}"));
        }

        foreach (string problem in problems) Console.WriteLine($"FAILED: {problem}");
        Console.WriteLine(problems.Count > 0 ? "The traffic test failed." : "The traffic test passed.");
        return problems.Count > 0 ? 1 : 0;
    }

    /// <summary>Drives with the steps and the places of the player from a file of compare.mjs, and writes down where everybody is.</summary>
    static void Replay(Traffic traffic, byte[][] files, VehicleModel[] models, string script, string output)
    {
        int horns = 0;
        traffic.HornSounded += vehicle => horns++;
        using var steps = new BinaryReader(File.OpenRead(script));
        using var record = new BinaryWriter(File.Create(output));
        foreach (byte[] file in files) Write(record, VehicleModel.Read(file, out int end), end);
        foreach (TrafficRoute route in traffic.Routes) Write(record, route);

        while (steps.BaseStream.Position < steps.BaseStream.Length)
        {
            float seconds = (float)steps.ReadDouble(), east = (float)steps.ReadDouble(), height = (float)steps.ReadDouble(), north = (float)steps.ReadDouble(), darkness = (float)steps.ReadDouble();
            bool isWritten = steps.ReadDouble() > 0.0;
            traffic.Update(seconds, new Vector3(east, height, north), darkness);
            if (!isWritten) continue;

            Write(record, traffic.Vehicles.Count, horns, traffic.Squeezed, traffic.GaveUp);
            foreach (TrafficRoute route in traffic.Routes) Write(record, route.NextIn);
            foreach (Vehicle vehicle in traffic.Vehicles) Write(record, vehicle, Array.IndexOf(models, vehicle.Model));
        }
    }

    static void Write(BinaryWriter record, params float[] values)
    {
        foreach (float value in values) record.Write((double)value);
    }

    static void Write(BinaryWriter record, string text) => Write(record, text.Select(letter => (float)letter).ToArray());

    static void Write(BinaryWriter record, Vector3[] places)
    {
        Write(record, places.Length);
        foreach (Vector3 place in places) Write(record, place.x, place.y, place.z);
    }

    static void Write(BinaryWriter record, VehicleModel model, int end)
    {
        VehicleModel.Shape shape = model.shape;
        Write(record, end, model.share, model.size.x, model.size.y, model.size.z, shape.width, shape.front, shape.back, shape.axles, shape.middle, shape.hitch, shape.pull);
        Write(record, model.kind + model.@as + string.Concat(model.colours));
        Write(record, model.parts.Length);
        foreach (VehicleModel.Part part in model.parts)
        {
            Write(record, part.name);
            Write(record, part.radius);
            Write(record, part.places);
            foreach (VehicleModel.Level level in part.levels) Write(record, level.vertices, level.indices);
        }

        Write(record, model.lamps);
        Write(record, model.tails);
    }

    static void Write(BinaryWriter record, TrafficRoute route)
    {
        Write(record, route.Length, route.Exit, route.RoomUntil.Length, route.Joins.Length);
        Write(record, route.RoomUntil);
        foreach (TrafficRoute.Joining join in route.Joins) Write(record, join.Other, join.At, join.Stop, join.Meets);
        for (int i = 0; i <= route.Length; i++) Write(record, route.Spots[i].x, route.Spots[i].y, route.Speeds[i], route.HeightAt(i), route.TiltAt(i));

        // Also between the samples and beyond both ends, and beside the line. These numbers are exact in both programs, and never half way between two samples.
        for (float at = -20.625f; at < route.Length + 40f; at += 23.75f)
        {
            Vector2 spot = route.Place(at, at % 7f - 3f, out Vector2 ahead);
            bool isFound = route.Find(spot, at - 9f, at + 14f, out float back, out float sideways), isBehind = route.Find(spot, at + 3f, at + 20f, out _, out _);
            Write(record, spot.x, spot.y, ahead.x, ahead.y, route.SpeedAt(at), route.HeightAt(at), route.TiltAt(at), route.RoomBetween(at, at + 17f), route.IsHighway(at) ? 1f : 0f, isFound ? 1f : 0f, back, sideways, isBehind ? 1f : 0f);
        }
    }

    static void Write(BinaryWriter record, Vehicle vehicle, int model)
    {
        Write(record, vehicle.Id, model, vehicle.Colour, vehicle.At, vehicle.Sideways, vehicle.Aim, vehicle.Speed, vehicle.Acceleration, vehicle.Standing, vehicle.Rolled, vehicle.Steering, vehicle.Lean);
        Write(record, vehicle);
        if (vehicle.Trolley == null) Write(record, new float[13]);
        else
        {
            Write(record, vehicle.IsTrolleyLoaded ? 2f : 1f, vehicle.Trolley.Colour, vehicle.Trolley.Rolled);
            Write(record, vehicle.Trolley);
        }
    }

    static void Write(BinaryWriter record, VehicleBody body)
    {
        Vector2 back = body.Circles[0], front = body.Circles[body.Circles.Length - 1];
        Write(record, body.Position.x, body.Position.y, body.Position.z, body.Heading, body.Pitch, body.Roll, back.x, back.y, front.x, front.y);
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
