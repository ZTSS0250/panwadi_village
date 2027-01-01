using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime;
using Panwadi;
using UnityEngine;

/// <summary>Lets the vehicles drive and looks for contacts, for vehicles that hang somewhere, and for how they treat somebody on the road.</summary>
sealed class DriveTest
{
    // Metres that two vehicles overlap. A little more is allowed when somebody makes them stop just anywhere, as in the test of the preview:
    // in a jam they squeeze past each other, and the corners of one that stands across a road stick out of the circles that the others see.
    const float Contact = 0.05f, ContactWhenStopped = 0.3f;
    // Seconds that a vehicle may stand when it is not at its stop.
    const float LongestStand = 45f;
    // Seconds that somebody stays on the road.
    const float StayFor = 14f;
    // Metres from the middle of a person to the side.
    const float PersonRadius = 0.35f;
    static readonly Vector3 Nowhere = new Vector3(1e5f, 0f, 1e5f);

    /// <summary>The outline of a vehicle or a trolley.</summary>
    sealed class Box
    {
        public readonly Vehicle Vehicle;
        public readonly Vector2 Middle;
        public readonly Vector2[] Corners;

        public Box(Vehicle vehicle, VehicleBody part)
        {
            Vehicle = vehicle;
            Middle = part.Spot;
            VehicleModel.Shape shape = part.Model.shape;
            Vector2 ahead = new Vector2(Mathf.Sin(part.Heading), Mathf.Cos(part.Heading)), side = new Vector2(ahead.y, -ahead.x) * (shape.width / 2f);
            Vector2 front = Middle + ahead * (shape.front - shape.middle), back = Middle - ahead * (shape.back + shape.middle);
            Corners = new[] { front + side, front - side, back - side, back + side };
        }

        /// <summary>How many metres two boxes overlap, 0 if they do not.</summary>
        public static float Overlap(Box a, Box b)
        {
            float least = float.PositiveInfinity;
            foreach (Box box in new[] { a, b })
            {
                for (int i = 0; i < 2; i++)
                {
                    Vector2 edge = box.Corners[i + 1] - box.Corners[i], across = new Vector2(edge.y, -edge.x) / edge.magnitude;
                    float[] mine = Array.ConvertAll(a.Corners, corner => Vector2.Dot(corner, across)), theirs = Array.ConvertAll(b.Corners, corner => Vector2.Dot(corner, across));
                    least = Mathf.Min(least, Mathf.Min(mine.Max(), theirs.Max()) - Mathf.Max(mine.Min(), theirs.Min()));
                    if (least <= 0f) return 0f;
                }
            }

            return least;
        }
    }

    public readonly List<string> Problems = new List<string>();

    readonly Traffic traffic;
    readonly float step;
    readonly Dictionary<(int, int), (float Depth, string Text)> contacts = new Dictionary<(int, int), (float, string)>();
    int horns, steps, fewest = int.MaxValue, busiest;
    long ticks, wasted;
    float longest, closest = float.PositiveInfinity, laziest = float.PositiveInfinity;
    string whoStands = "";

    public DriveTest(Traffic traffic, float step)
    {
        this.traffic = traffic;
        this.step = step;
        traffic.HornSounded += vehicle => horns++;
        // A garbage collection in the background would change the count of the allocated bytes at any moment.
        GCSettings.LatencyMode = GCLatencyMode.Batch;
    }

    /// <summary>What the traffic takes for granted: the narrow places of a route come one after the other, and none of them twice.</summary>
    public static List<string> ProblemsOf(TrafficPlan plan)
    {
        var problems = new List<string>();
        foreach (TrafficPlan.Route route in plan.routes)
        {
            for (int i = 1; i < route.waits.Length; i++)
            {
                if (route.waits[i].from <= route.waits[i - 1].to) problems.Add($"Two narrow places of \"{route.name}\" overlap near {route.waits[i].from} m.");
            }

            if (route.waits.Select(wait => wait.zone).Distinct().Count() < route.waits.Length) problems.Add($"\"{route.name}\" comes to a narrow place twice.");
        }

        return problems;
    }

    /// <param name="withJam">Also lets somebody block the highway for ten minutes, which takes a while.</param>
    public void Run(float minutes, bool withJam)
    {
        DriveAlone(minutes * 60f);
        foreach (TrafficRoute route in traffic.Routes) StepInFront(route);
        Console.WriteLine($"  Somebody in front of a vehicle on each of {traffic.Routes.Length} routes: never closer than {closest:0.00} m, and at least {laziest:0.0} m/s in the 12 s after they left");
        StandBelow(traffic.Routes.First(route => route.Plan.isFast));
        if (withJam) BlockTheHighway();

        Console.WriteLine($"  {horns} times a horn. {ticks * 1000.0 / Stopwatch.Frequency / steps:0.000} ms for each step, {wasted} bytes of memory in the steps without a new vehicle");
        if (horns == 0) Problems.Add("No horn.");
        if (wasted > 0) Problems.Add("Memory is allocated although no new vehicle comes.");
    }

    /// <summary>Nobody is about.</summary>
    void DriveAlone(float seconds)
    {
        var sums = new Dictionary<TrafficRoute, (int Count, float Speed)>();
        for (int i = 0; i * step < seconds; i++)
        {
            Step(Nowhere);
            if (i * step > 60f) fewest = Math.Min(fewest, traffic.Vehicles.Count);
            if (i % 300 > 0) continue;

            foreach (Vehicle vehicle in traffic.Vehicles)
            {
                sums.TryGetValue(vehicle.Route, out (int Count, float Speed) sum);
                sums[vehicle.Route] = (sum.Count + 1, sum.Speed + vehicle.Speed);
            }
        }

        Console.WriteLine($"  {seconds / 60f} minutes: {fewest} to {busiest} vehicles, {sums.Values.Sum(sum => sum.Speed) / sums.Values.Sum(sum => sum.Count):0.0} m/s on average. Longest stand {longest:0} s{whoStands}. Squeezed past {traffic.Squeezed}, gave up {traffic.GaveUp}, contacts {contacts.Count}");
        foreach (TrafficRoute route in traffic.Routes)
        {
            if (!sums.ContainsKey(route)) Problems.Add($"Nobody drives on \"{route.Plan.name}\".");
        }

        ReportContacts("Vehicles run into each other", Contact);
        if (longest > LongestStand) Problems.Add($"A vehicle hangs somewhere{whoStands}.");
        if (traffic.GaveUp > 0) Problems.Add("A vehicle gave up.");
    }

    /// <summary>Somebody steps in front of the next vehicle, stays for a while and goes away.</summary>
    void StepInFront(TrafficRoute route)
    {
        Vehicle vehicle = NextOn(route);
        if (vehicle == null) return;

        float before = vehicle.Speed, ahead = DistanceAhead(vehicle), nearest = float.PositiveInfinity, fastest = 0f;
        Vector3 person = OnRoad(route, vehicle.Front + ahead);
        for (float time = 0f; time < StayFor; time += step)
        {
            Step(person);
            nearest = Mathf.Min(nearest, NearestTo(person));
        }

        float stood = vehicle.Speed;
        for (float time = 0f; time < 12f; time += step)
        {
            Step(Nowhere);
            fastest = Mathf.Max(fastest, vehicle.Speed);
        }

        closest = Mathf.Min(closest, nearest);
        laziest = Mathf.Min(laziest, fastest);
        string who = $"on \"{route.Plan.name}\": {vehicle.Kind} at {before:0.0} m/s, somebody {ahead:0} m ahead, nearest {nearest:0.00} m, then {stood:0.0} m/s, at most {fastest:0.0} m/s afterwards";
        if (nearest < 0.1f) Problems.Add($"A vehicle ran into somebody {who}.");
        if (stood > 0.3f) Problems.Add($"Nobody stops for somebody {who}.");
        // Not at the end of that time, when it may have to wait for others.
        if (fastest < 1.5f) Problems.Add($"Nobody drives on after somebody left {who}.");
        ReportContacts("Vehicles run into each other behind somebody", ContactWhenStopped);
    }

    /// <summary>Somebody walks below a bridge while a vehicle drives over it.</summary>
    void StandBelow(TrafficRoute route)
    {
        Vehicle vehicle = NextOn(route);
        if (vehicle == null) return;

        Vector3 person = OnRoad(route, vehicle.Front + DistanceAhead(vehicle));
        person.y -= 4f;
        float before = vehicle.Speed, slowest = before, nearest = float.PositiveInfinity;
        bool isNoticed = false;
        for (float time = 0f; time < StayFor; time += step)
        {
            Step(person);
            nearest = Mathf.Min(nearest, NearestTo(person));
            slowest = Mathf.Min(slowest, vehicle.Speed);
            isNoticed |= traffic.Vehicles.Exists(one => one.IsByPerson);
        }

        Console.WriteLine($"  Somebody 4 m below the road: {vehicle.Kind} at {before:0.0} m/s, never slower than {slowest:0.0} m/s");
        if (isNoticed || nearest > 0f) Problems.Add("Vehicles stop for somebody who is not on the road.");
    }

    /// <summary>Somebody stays in the slow lane for ten minutes. Vehicles queue up behind, and must get going again.</summary>
    void BlockTheHighway()
    {
        TrafficRoute route = traffic.Routes[0];
        Vector3 person = OnRoad(route, route.Length / 2f);
        busiest = 0;
        for (float time = 0f; time < 600f; time += step) Step(person);
        int most = busiest, gaveUp = traffic.GaveUp;
        for (float time = 0f; time < 120f; time += step) Step(Nowhere);
        int standing = traffic.Vehicles.Count(vehicle => vehicle.Route == route && vehicle.Stuck > 30f);
        Console.WriteLine($"  Somebody on the highway for 10 minutes: at most {most} vehicles, {gaveUp} of them vanished far behind. {standing} still stand 2 minutes later");
        if (most > 90) Problems.Add("Too many vehicles.");
        if (standing > 0) Problems.Add("The highway stays blocked.");
        ReportContacts("Vehicles run into each other in the queue", ContactWhenStopped);
    }

    /// <summary>A vehicle that does not overtake just now, with nobody between it and the place where somebody will stand.</summary>
    Vehicle NextOn(TrafficRoute route)
    {
        for (float time = 0f; time < 600f; time += step)
        {
            Step(Nowhere);
            // A bus that comes to its stop would stand there anyway.
            Vehicle vehicle = traffic.Vehicles.Find(one => one.Route == route && one.At > 200f && one.At < route.Length - 700f && one.Speed > 3f && one.Aim > -1f && !(one.MustHalt && route.Plan.halt - one.Front < 150f) && !traffic.Vehicles.Exists(other => IsBefore(other, one)));
            if (vehicle != null) return vehicle;
        }

        Problems.Add($"No vehicle on \"{route.Plan.name}\".");
        return null;
    }

    static bool IsBefore(Vehicle other, Vehicle one)
    {
        Vector2 offset = other.Spot - one.Spot;
        return other != one && offset.magnitude < DistanceAhead(one) + 25f && Vector2.Dot(offset, new Vector2(Mathf.Sin(one.Heading), Mathf.Cos(one.Heading))) > 0f;
    }

    /// <summary>Far enough for a driver to stop without a shock.</summary>
    static float DistanceAhead(Vehicle vehicle) => 9f + vehicle.Speed * 1.4f + vehicle.Speed * vehicle.Speed / 7f;

    static Vector3 OnRoad(TrafficRoute route, float at)
    {
        Vector2 spot = route.Place(at, 0f, out _);
        return new Vector3(spot.x, route.HeightAt(at), spot.y);
    }

    /// <summary>Metres between a person and the next vehicle.</summary>
    float NearestTo(Vector3 person)
    {
        float nearest = float.PositiveInfinity;
        foreach (Vehicle vehicle in traffic.Vehicles)
        {
            for (VehicleBody part = vehicle; part != null; part = part.Trolley)
            {
                foreach (Vector2 circle in part.Circles) nearest = Mathf.Min(nearest, Vector2.Distance(circle, new Vector2(person.x, person.z)) - part.Model.shape.width / 2f - PersonRadius);
            }
        }

        return nearest;
    }

    void Step(Vector3 player)
    {
        int newest = Newest();
        long memory = GC.GetAllocatedBytesForCurrentThread(), start = Stopwatch.GetTimestamp();
        traffic.Update(step, player, 0f);
        ticks += Stopwatch.GetTimestamp() - start;
        memory = GC.GetAllocatedBytesForCurrentThread() - memory;
        if (Newest() == newest) wasted += memory;

        busiest = Math.Max(busiest, traffic.Vehicles.Count);
        foreach (Vehicle vehicle in traffic.Vehicles)
        {
            if (vehicle.Standing <= longest || vehicle.HaltFor > 0f || player.x != Nowhere.x) continue;
            longest = vehicle.Standing;
            whoStands = $": {vehicle.Kind} on \"{vehicle.Route.Plan.name}\" at {vehicle.At:0} m";
        }

        if (++steps % Mathf.Max(1, Mathf.RoundToInt(0.2f / step)) == 0) LookForContacts();
    }

    /// <summary>The number of the vehicle that was made last.</summary>
    int Newest()
    {
        int newest = -1;
        foreach (Vehicle vehicle in traffic.Vehicles) newest = Math.Max(newest, vehicle.Id);
        foreach (TrafficRoute route in traffic.Routes) newest = Math.Max(newest, route.Next?.Id ?? -1);
        return newest;
    }

    void LookForContacts()
    {
        var boxes = new List<Box>();
        foreach (Vehicle vehicle in traffic.Vehicles)
        {
            for (VehicleBody part = vehicle; part != null; part = part.Trolley) boxes.Add(new Box(vehicle, part));
        }

        for (int i = 0; i < boxes.Count; i++)
        {
            for (int k = i + 1; k < boxes.Count; k++)
            {
                Vehicle a = boxes[i].Vehicle, b = boxes[k].Vehicle;
                if (a == b || Mathf.Abs(boxes[i].Middle.x - boxes[k].Middle.x) > 12f || Mathf.Abs(boxes[i].Middle.y - boxes[k].Middle.y) > 12f) continue;

                float depth = Box.Overlap(boxes[i], boxes[k]);
                contacts.TryGetValue((a.Id, b.Id), out (float Depth, string Text) before);
                if (depth > Contact && depth > before.Depth) contacts[(a.Id, b.Id)] = (depth, $"{depth:0.00} m after {steps * step:0} s: {Describe(a)} and {Describe(b)}");
            }
        }
    }

    static string Describe(Vehicle vehicle) => $"{vehicle.Kind} ({vehicle.Route.Plan.name}, {vehicle.Speed:0.0} m/s, at {vehicle.At:0}, sideways {vehicle.Sideways:0.0})";

    void ReportContacts(string what, float allowed)
    {
        foreach ((_, string text) in contacts.Values) Console.WriteLine($"    Contact, {text}");
        if (contacts.Values.Any(contact => contact.Depth > allowed)) Problems.Add($"{what}.");
        contacts.Clear();
    }
}
