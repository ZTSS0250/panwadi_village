using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    /// <summary>Something that stands on the road: a vehicle, its trolley, or a parked one.</summary>
    public class VehicleBody
    {
        public readonly VehicleModel Model;
        /// <summary>A number that chooses the paint, the riders and their clothes.</summary>
        public int Colour;

        /// <summary>The middle of it, on the road.</summary>
        public Vector3 Position;
        /// <summary>Where it looks, in radians clockwise from north.</summary>
        public float Heading;
        /// <summary>Slopes in radians: positive when the front is higher, and when the left side is higher.</summary>
        public float Pitch, Roll;
        /// <summary>How far a two-wheeler leans to the right, in radians. Comes on top of the slope.</summary>
        public float Lean;
        /// <summary>Metres driven, for the wheels.</summary>
        public float Rolled;
        /// <summary>How far the front wheels are turned to the right, in radians.</summary>
        public float Steering;
        /// <summary>The outline as a row of circles from the back to the front, each as wide as the vehicle. x is east, y is north.</summary>
        public readonly Vector2[] Circles;
        /// <summary>What it pulls. Null for most of them.</summary>
        public VehicleBody Trolley;

        public VehicleBody(VehicleModel model)
        {
            Model = model;
            VehicleModel.Shape shape = model.shape;
            Circles = new Vector2[Mathf.Max(2, Mathf.CeilToInt((shape.back + shape.front) / shape.width))];
        }

        /// <summary>Its middle on the map: x is east, y is north.</summary>
        public Vector2 Spot => new Vector2(Position.x, Position.z);

        /// <summary>Call it after Position or Heading have changed.</summary>
        public void PlaceCircles()
        {
            VehicleModel.Shape shape = Model.shape;
            Vector2 spot = Spot, ahead = new Vector2(Mathf.Sin(Heading), Mathf.Cos(Heading));
            float first = shape.width / 2f - shape.back - shape.middle, row = shape.back + shape.front - shape.width;
            for (int i = 0; i < Circles.Length; i++) Circles[i] = spot + ahead * (first + row * i / (Circles.Length - 1));
        }
    }

    /// <summary>How a kind of vehicle is driven.</summary>
    public sealed class Driver
    {
        /// <summary>What is comfortable, in metres per second squared.</summary>
        public const float Braking = 1.5f;

        static readonly Dictionary<string, Driver> Kinds = new Dictionary<string, Driver>
        {
            ["motorcycle"] = new Driver(13f, 2f),
            ["scooter"] = new Driver(11f, 1.6f),
            ["auto"] = new Driver(9.5f, 1.1f),
            ["hatchback"] = new Driver(21f, 1.8f),
            ["suv"] = new Driver(21f, 1.7f),
            ["tractor"] = new Driver(6.5f, 0.8f),
            ["truck"] = new Driver(14.5f, 0.6f),
            ["bus"] = new Driver(15f, 0.7f)
        };

        /// <summary>Usual speed in metres per second.</summary>
        public readonly float Speed;
        /// <summary>How quickly it picks up speed, in metres per second squared.</summary>
        public readonly float Pull;

        Driver(float speed, float pull)
        {
            Speed = speed;
            Pull = pull;
        }

        public static Driver Of(string kind) => Kinds.TryGetValue(kind, out Driver driver) ? driver : throw new KeyNotFoundException($"Nobody knows how to drive a \"{kind}\".");
    }

    /// <summary>One vehicle under way: where it is and how it moves. Traffic decides what its driver does.</summary>
    public sealed class Vehicle : VehicleBody
    {
        // How it moves over: so many metres for each metre driven, never faster than this in metres per second, and metres per second squared.
        const float SidewaysShare = 0.2f, SidewaysSpeed = 1.5f, SidewaysPush = 2.5f;
        const float FullTurn = 2f * Mathf.PI;
        const float Gravity = 9.81f;
        // Share of the trolleys that are loaded.
        const float LoadShare = 0.55f;
        // Metres per second. Slower than the first it counts as standing, and faster than the second it has come out of the crowd.
        const float Standstill = 0.15f, FreeAgain = 2f;

        /// <summary>motorcycle, scooter, auto, hatchback, suv, tractor, truck or bus: how it drives and sounds.</summary>
        public readonly string Kind;
        /// <summary>Usual speed and pull.</summary>
        public readonly Driver Driver;
        public readonly bool IsTrolleyLoaded;
        public readonly TrafficRoute Route;
        /// <summary>Whoever came first has the lower number.</summary>
        public readonly int Id;
        /// <summary>With the trolley, if it has one. Metres.</summary>
        public readonly float Length, HalfWidth;
        /// <summary>Not everybody drives equally fast: times the usual speed.</summary>
        public readonly float Hurry;

        /// <summary>How far the rear axle has come along the route, in metres.</summary>
        public float At;
        /// <summary>Metres per second.</summary>
        public float Speed;
        /// <summary>Metres per second squared, negative while it brakes.</summary>
        public float Acceleration;
        /// <summary>Seconds since it stopped, 0 while it moves.</summary>
        public float Standing;

        /// <summary>Metres to the left of the line, where it is and where it wants to be.</summary>
        public float Sideways, Aim;
        /// <summary>How fast it moves to the left, in metres per second.</summary>
        public float Drift;

        // What its driver has in mind. Only Traffic uses it.

        /// <summary>Seconds until he looks around again.</summary>
        public float ThinkIn;
        /// <summary>Seconds of standing since it last drove freely. Creeping on for a few centimetres does not count.</summary>
        public float Stuck;
        /// <summary>Whether a person stands in his way, for how many seconds already, and seconds until he may sound the horn again.</summary>
        public bool IsByPerson;
        public float Blocked, HornIn;
        /// <summary>The next narrow place that he has not been let into, and the first that he has not left yet: he is in all from this one to the one before the next.</summary>
        public int NextWait, FirstHeld;
        /// <summary>He waits at a narrow place and makes room for whoever comes out.</summary>
        public bool IsWaiting;
        /// <summary>Whether he has been at his stop, and how many seconds he still stays there.</summary>
        public bool HasHalted;
        public float HaltFor;
        /// <summary>How fast those drive in the own lane that keep him from coming back before his exit or his stop.</summary>
        public float Beside = float.PositiveInfinity;
        /// <summary>He squeezes past another vehicle.</summary>
        public bool IsSqueezing;

        // Metres from the rear axle to the end of the vehicle or of its trolley.
        readonly float tail;
        // It dips when it brakes, in radians.
        float nod;

        /// <param name="trolley">Null for most.</param>
        public Vehicle(string kind, VehicleModel model, VehicleModel trolley, TrafficRoute route, float at, int id, System.Random random) : base(model)
        {
            Kind = kind;
            Driver = Driver.Of(kind);
            Route = route;
            At = at;
            Id = id;
            Hurry = 0.84f + (float)random.NextDouble() * 0.16f;
            Colour = random.Next(1000);
            if (trolley != null)
            {
                IsTrolleyLoaded = random.NextDouble() < LoadShare;
                Trolley = new VehicleBody(trolley) { Colour = random.Next(1000) };
            }

            VehicleModel.Shape shape = model.shape;
            tail = trolley == null ? shape.back : shape.hitch + trolley.shape.pull + trolley.shape.back;
            Length = shape.front + tail;
            HalfWidth = Mathf.Max(shape.width, trolley == null ? 0f : trolley.shape.width) / 2f;
            Pose(0f);
        }

        /// <summary>Its front end along the route, in metres.</summary>
        public float Front => At + Model.shape.front;

        /// <summary>Its rear end, or that of its trolley.</summary>
        public float Rear => At - tail;

        /// <summary>Whether it still has to stop for its passengers.</summary>
        public bool MustHalt => Route.Plan.halt > 0f && !HasHalted;

        /// <summary>Whether it is in a narrow place, or was let into it. "Wait" is the number of the place among the waits of its route.</summary>
        public bool Holds(int wait) => wait >= FirstHeld && wait < NextWait;

        /// <summary>How far to the left of the line it will be after so many metres.</summary>
        public float SidewaysAfter(float metres)
        {
            float moving = Aim - Sideways, pace = Mathf.Min(SidewaysSpeed, Speed * SidewaysShare);
            // It takes a moment until it moves over at full speed.
            float late = Speed * Mathf.Abs(Mathf.Sign(moving) * pace - Drift) / SidewaysPush / 2f, most = Mathf.Max(0f, metres - late) * (pace / Mathf.Max(0.1f, Speed));
            return Sideways + Mathf.Clamp(moving, -most, most);
        }

        /// <summary>Drives on for so many seconds, the way its driver has decided.</summary>
        public void Move(float seconds)
        {
            float before = Speed;
            Speed = Mathf.Max(0f, Speed + Acceleration * seconds);
            float travelled = (before + Speed) / 2f * seconds;
            At += travelled;
            Rolled += travelled;
            Standing = Speed < Standstill ? Standing + seconds : 0f;
            if (Speed < Standstill) Stuck += seconds;
            else if (Speed > FreeAgain) Stuck = 0f;

            // Moves over sideways only while it drives.
            float wanted = Mathf.Clamp((Aim - Sideways) * 0.9f, -1f, 1f) * Mathf.Min(SidewaysSpeed, Speed * SidewaysShare);
            Drift = Speed < 0.1f ? 0f : Mathf.MoveTowards(Drift, wanted, SidewaysPush * seconds);
            Sideways += Drift * seconds;
            nod = Mathf.Lerp(nod, Mathf.Clamp(Acceleration, -4f, 2f) * 0.011f, 5f * seconds);
            Pose(seconds);
        }

        /// <summary>Both axles follow the line, so the body turns as a real one does.</summary>
        void Pose(float seconds)
        {
            VehicleModel.Shape shape = Model.shape;
            float slant = Mathf.Clamp(Drift / Mathf.Max(1.2f, Speed), -0.3f, 0.3f), frontAt = At + shape.axles;
            Vector2 rear = Route.Place(At, Sideways, out _), front = Route.Place(frontAt, Sideways + slant * shape.axles, out Vector2 way), ahead = (front - rear).normalized;
            float low = Route.HeightAt(At), high = Route.HeightAt(frontAt), tilt = Route.TiltAt(At);

            float heading = Mathf.Atan2(ahead.x, ahead.y), turned = TurnBetween(Heading, heading);
            Heading = heading;
            Position = OnMap(rear + ahead * shape.middle, low + (high - low) * shape.middle / shape.axles + Sideways * tilt);
            Pitch = Mathf.Atan2(high - low, shape.axles) + nod;
            Roll = Mathf.Atan((tilt + Route.TiltAt(frontAt)) / 2f);
            Steering = Mathf.Clamp((TurnBetween(heading, Mathf.Atan2(way.x, way.y)) - slant) * 1.6f, -0.6f, 0.6f);
            float leaning = Model.IsTwoWheeler && seconds > 0f ? Mathf.Clamp(Mathf.Atan(Speed * turned / seconds / Gravity), -0.5f, 0.5f) : 0f;
            Lean = Mathf.Lerp(Lean, leaning, 4f * seconds);
            PlaceCircles();
            if (Trolley != null) Pull(rear - ahead * shape.hitch, low);
        }

        /// <summary>The axle of the trolley follows the line, and its drawbar points to the hook of the tractor.</summary>
        void Pull(Vector2 hook, float height)
        {
            VehicleModel.Shape shape = Trolley.Model.shape;
            float at = At - Model.shape.hitch - shape.pull, ground = Route.HeightAt(at), tilt = Route.TiltAt(at);
            Vector2 ahead = (hook - Route.Place(at, Sideways, out _)).normalized;
            Trolley.Rolled = Rolled;
            Trolley.Heading = Mathf.Atan2(ahead.x, ahead.y);
            Trolley.Pitch = Mathf.Atan2(height - ground, shape.pull + Model.shape.hitch);
            Trolley.Roll = Mathf.Atan(tilt);
            // Placed from the hook, so that no gap opens in a bend.
            Trolley.Position = OnMap(hook - ahead * (shape.pull - shape.middle), ground + Mathf.Tan(Trolley.Pitch) * shape.middle + Sideways * tilt);
            Trolley.PlaceCircles();
        }

        static Vector3 OnMap(Vector2 spot, float height) => new Vector3(spot.x, height, spot.y);

        /// <summary>The shortest turn from one direction to another in radians, positive to the right.</summary>
        static float TurnBetween(float from, float to) => Mathf.Repeat(to - from + Mathf.PI, FullTurn) - Mathf.PI;
    }
}
