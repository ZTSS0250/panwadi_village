using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    /// <summary>A person or an animal on the road.</summary>
    public sealed class Walker
    {
        /// <summary>With the height of the ground below the feet, because nobody stops for somebody under a bridge.</summary>
        public Vector3 Position;
        /// <summary>Metres from the middle to the side.</summary>
        public float Radius = 0.35f;
    }

    /// <summary>
    /// Who drives where. The vehicles follow the routes of the plan, keep a distance, overtake on the highway, wait at narrow places and stop for people.
    /// Only numbers, so that it runs outside Unity too: Test-tools/traffic compares it with PhonePreview/src/traffic.js, which follows the same rules.
    /// </summary>
    public sealed class Traffic
    {
        /// <summary>There are never more under way, even when somebody blocks the road for a long time.</summary>
        public const int MostVehicles = 90;

        // Seconds. After a longer break between two pictures nobody catches up, or they would drive into each other.
        const float LongestStep = 0.1f;
        // Of the tractors.
        const float TrolleyShare = 0.6f;
        // Metres. New ones come only when the player is further than this from the start of the route.
        const float Unseen = 130f;
        // Seconds between two looks around, also for those further from the player than so many metres.
        const float ThinkEvery = 0.12f, ThinkFarAway = 0.24f, FarAway = 350f;
        // Metres. A driver knows of the vehicles around him, but looks no further ahead than this.
        const float Neighbours = 76f, Farthest = 60f;

        // A comfortable distance: metres while standing, and seconds while driving.
        const float StandingGap = 1.4f, TimeGap = 1.1f;
        // Metres per second squared.
        const float HardestBraking = 8f;

        // Metres between the two lanes of the highway.
        const float LaneWidth = 3.6f;
        // Metres. Nobody begins to overtake closer than this to his exit or to his stop.
        const float OvertakingRoom = 260f;
        // Metres per second slower than those beside him, to get back behind them before the exit or the stop.
        const float DropBack = 3f;
        // Metres. Who still drives in the fast lane so close to his stop goes on without stopping.
        const float MissedStop = 40f;
        // Seconds that it takes to become as slow as somebody in the other lane.
        const float SlowDown = 4f;

        // Metres beside another vehicle, and beside a person.
        const float Margin = 0.22f, PersonMargin = 0.5f;
        // Metres. Whoever stands so far below a bridge is not on the road.
        const float SameLevel = 2.5f;
        // Seconds until a driver squeezes past another vehicle, and metres per second meanwhile.
        const float Patience = 6f, Creeping = 1.2f;
        // Seconds that a person stands in the way until the horn sounds, and until it sounds again, at least and at most.
        const float HornAfter = 1.3f, HornAgainSoonest = 5f, HornAgainLatest = 9f;
        // Seconds. A vehicle that hangs somewhere for so long vanishes, if the player is further away than so many metres.
        const float GiveUpAfter = 50f, NearPlayer = 200f;

        /// <summary>What a driver sees before him.</summary>
        struct Sight
        {
            /// <summary>The nearest thing in his way: how many metres it is to it, and how fast it drives on.</summary>
            public float Gap, Speed;
            public bool IsPerson;
            /// <summary>Somebody walks close to his way.</summary>
            public bool IsPersonNear;
            /// <summary>He passes another vehicle with less room than usual.</summary>
            public bool IsTight;
        }

        /// <summary>A driver sounds his horn because somebody stands in his way.</summary>
        public event Action<Vehicle> HornSounded;

        /// <summary>In the order of the plan.</summary>
        public readonly TrafficRoute[] Routes;

        /// <summary>All that are under way. Only read it: others come and go in Update.</summary>
        public List<Vehicle> Vehicles { get; } = new List<Vehicle>(MostVehicles);

        /// <summary>Everybody whom the drivers have to look out for. The first one is the player, who is moved by Update.</summary>
        public List<Walker> Walkers { get; } = new List<Walker> { new Walker() };

        /// <summary>How often a driver had to squeeze past another one, and how often one gave up. For the test.</summary>
        public int Squeezed { get; private set; }
        public int GaveUp { get; private set; }

        readonly VehicleModel[] models;
        readonly System.Random random;
        // For each narrow place, whether a vehicle of one route must not be in it together with one of another route.
        readonly bool[,,] isAgainst;
        // Those around the driver who is thinking.
        readonly List<Vehicle> near = new List<Vehicle>(MostVehicles);
        int created;

        /// <param name="models">All of them, also the trolley.</param>
        /// <param name="roadHeight">Height of the road, so many metres east and so many metres north. It is asked here for every metre of all routes, about 94,000 times, and never again.</param>
        public Traffic(TrafficPlan plan, IReadOnlyList<VehicleModel> models, Func<float, float, float> roadHeight, System.Random random)
        {
            this.models = new List<VehicleModel>(models).ToArray();
            this.random = random;

            Routes = new TrafficRoute[plan.routes.Length];
            for (int i = 0; i < Routes.Length; i++)
            {
                Routes[i] = new TrafficRoute(plan, i, roadHeight) { NextIn = Dice() * plan.routes[i].every };
                // An error at the start is better than one when the first of them comes.
                foreach (string kind in plan.routes[i].kinds) ModelOf(kind, 0f);
            }

            isAgainst = new bool[plan.narrows.Length, Routes.Length, Routes.Length];
            for (int zone = 0; zone < plan.narrows.Length; zone++)
            {
                int[] pairs = plan.narrows[zone].conflicts;
                for (int i = 0; i < pairs.Length; i += 2) isAgainst[zone, pairs[i], pairs[i + 1]] = isAgainst[zone, pairs[i + 1], pairs[i]] = true;
            }

            Fill();
        }

        /// <summary>One of the models of a kind, the usual ones more often. "Dice" is a number from 0 to 1.</summary>
        public VehicleModel ModelOf(string kind, float dice)
        {
            VehicleModel[] ofKind = Array.FindAll(models, model => model.@as == kind);
            if (ofKind.Length == 0) throw new InvalidOperationException($"There is no model for a \"{kind}\".");
            return ofKind[PickOne(Array.ConvertAll(ofKind, model => model.share), dice)];
        }

        /// <summary>Call it before the player and the camera move, so that both know where the vehicles are in the next picture.</summary>
        /// <param name="player">With the height of the ground below his feet.</param>
        /// <param name="darkness">0 by day, 1 at night, when fewer people are on the road.</param>
        public void Update(float seconds, Vector3 player, float darkness)
        {
            seconds = Mathf.Min(seconds, LongestStep);
            Walkers[0].Position = player;
            var watcher = new Vector2(player.x, player.z);
            foreach (TrafficRoute route in Routes) Send(route, seconds, watcher, darkness);
            foreach (Vehicle vehicle in Vehicles)
            {
                vehicle.ThinkIn -= seconds;
                if (vehicle.ThinkIn <= 0f)
                {
                    Think(vehicle);
                    vehicle.ThinkIn += Mathf.Max(seconds, Vector2.Distance(vehicle.Spot, watcher) > FarAway ? ThinkFarAway : ThinkEvery);
                }

                if (vehicle.HaltFor > 0f) vehicle.HaltFor -= seconds;
                vehicle.HornIn -= seconds;
                vehicle.Move(seconds);
            }

            for (int i = Vehicles.Count - 1; i >= 0; i--)
            {
                Vehicle vehicle = Vehicles[i];
                float away = Vector2.Distance(vehicle.Spot, watcher);
                bool hangs = vehicle.Stuck > GiveUpAfter && vehicle.HaltFor <= 0f && !vehicle.IsByPerson && away > NearPlayer;
                if (hangs) GaveUp++;
                // Behind the end of the map they drive on, until they are far from him.
                if (hangs || vehicle.Rear > vehicle.Route.Length + (away < 400f ? 300f : 0f)) Vehicles.RemoveAt(i);
            }
        }

        // ---------------------------------------------------------------- where they come from

        /// <summary>Those that are already under way at the start.</summary>
        void Fill()
        {
            foreach (TrafficRoute route in Routes)
            {
                for (float at = route.Length - 30f - Dice() * 60f; at > 20f; at -= route.Speeds[(int)at] * 0.85f * route.Plan.every * (0.6f + Dice() * 0.8f))
                {
                    Vehicle vehicle = Create(route, at);
                    if ((route.Plan.halt > 0f && Mathf.Abs(route.Plan.halt - at) < 25f) || IsAtNarrow(vehicle) || IsTaken(vehicle, 5f)) continue;

                    vehicle.FirstHeld = vehicle.NextWait = Array.FindAll(route.Plan.waits, wait => wait.to < vehicle.Rear).Length;
                    vehicle.HasHalted = at > route.Plan.halt;
                    vehicle.Speed = Mathf.Min(route.Speeds[(int)at], vehicle.Driver.Speed) * vehicle.Hurry;
                    Vehicles.Add(vehicle);
                }
            }
        }

        static bool IsAtNarrow(Vehicle vehicle) => Array.Exists(vehicle.Route.Plan.waits, wait => vehicle.Front > wait.from - 6f && vehicle.Rear < wait.to + 1f);

        /// <summary>Sends the next vehicle on its way when it is time.</summary>
        void Send(TrafficRoute route, float seconds, Vector2 watcher, float darkness)
        {
            route.NextIn -= seconds;
            if (route.NextIn > 0f) return;

            // It stays ready until there is room for it and nobody sees where it comes from.
            Vehicle vehicle = route.Next ??= Create(route, 0f);
            if (Vector2.Distance(route.Spots[0], watcher) < Unseen || Vehicles.Count >= MostVehicles || IsTaken(vehicle, 9f))
            {
                route.NextIn = 2f;
                return;
            }

            route.Next = null;
            vehicle.Speed = Mathf.Min(route.Speeds[0], vehicle.Driver.Speed) * vehicle.Hurry;
            Vehicles.Add(vehicle);
            route.NextIn = route.Plan.every * (0.55f + Dice() * 0.9f) * (1f + 1.4f * darkness);
        }

        Vehicle Create(TrafficRoute route, float at)
        {
            string kind = route.Plan.kinds[PickOne(route.Plan.shares, Dice())];
            VehicleModel model = ModelOf(kind, Dice()), trolley = kind == "tractor" && Dice() < TrolleyShare ? ModelOf("trolley", 0f) : null;
            return new Vehicle(kind, model, trolley, route, at, created++, random) { ThinkIn = Dice() * ThinkEvery };
        }

        /// <summary>Whether anybody is closer to a new vehicle than so many metres.</summary>
        bool IsTaken(Vehicle vehicle, float room)
        {
            foreach (Vehicle other in Vehicles)
            {
                if (Vector2.Distance(other.Spot, vehicle.Spot) <= room + 25f && AreCloser(other, vehicle, room + other.HalfWidth + vehicle.HalfWidth)) return true;
            }

            return false;
        }

        static bool AreCloser(Vehicle one, Vehicle other, float metres)
        {
            for (VehicleBody a = one; a != null; a = a.Trolley)
            {
                for (VehicleBody b = other; b != null; b = b.Trolley)
                {
                    foreach (Vector2 mine in a.Circles)
                    {
                        foreach (Vector2 theirs in b.Circles)
                        {
                            if (Vector2.Distance(mine, theirs) < metres) return true;
                        }
                    }
                }
            }

            return false;
        }

        float Dice() => (float)random.NextDouble();

        /// <summary>The number of one of several things. Each comes up as often as its share says.</summary>
        static int PickOne(float[] shares, float dice)
        {
            float left = 0f;
            foreach (float share in shares) left += share;
            left *= dice;
            for (int i = 0; i < shares.Length - 1; i++)
            {
                left -= shares[i];
                if (left <= 0f) return i;
            }

            return shares.Length - 1;
        }

        // ---------------------------------------------------------------- what a driver does

        /// <summary>Decides how hard to push the pedals, and where on the road to drive.</summary>
        void Think(Vehicle vehicle)
        {
            near.Clear();
            foreach (Vehicle other in Vehicles)
            {
                if (other != vehicle && Vector2.Distance(other.Spot, vehicle.Spot) < Neighbours) near.Add(other);
            }

            TrafficRoute route = vehicle.Route;
            float speed = vehicle.Speed, pull = vehicle.Driver.Pull, look = Mathf.Clamp(6f + speed * 1.6f + speed * speed / (2f * Driver.Braking), 9f, Farthest);
            float wanted = Mathf.Min(route.SpeedAt(vehicle.Front), Mathf.Min(vehicle.Driver.Speed, route.SpeedAt(vehicle.At + vehicle.Model.shape.axles)) * vehicle.Hurry);

            // How far it is to the thing before him that matters, and how fast that drives on.
            float gap = float.PositiveInfinity, slowest = 0f;
            WaitAtNarrows(vehicle, look, ref gap);
            GiveWay(vehicle, look, ref gap);
            Halt(vehicle, ref gap);
            PassOthers(vehicle);
            wanted = Mathf.Min(wanted, Mathf.Max(3f, vehicle.Beside - DropBack));
            // Nobody turns off across the lane beside it.
            if (vehicle.Aim < -1f) StopAt(route.Exit, vehicle, ref gap);

            Sight ahead = LookAhead(vehicle, look);
            // What counts is not what comes first, but what asks for more braking: a place to stop can matter more than a vehicle before it that drives on.
            if (RoomBehind(ahead.Speed, vehicle) / Mathf.Max(0.05f, ahead.Gap) > RoomBehind(slowest, vehicle) / Mathf.Max(0.05f, gap))
            {
                gap = ahead.Gap;
                slowest = ahead.Speed;
            }

            if (ahead.IsTight) wanted = Mathf.Min(wanted, Creeping);
            if (ahead.IsPersonNear) wanted = Mathf.Min(wanted, route.IsHighway(vehicle.At) ? 10f : 3.6f);
            vehicle.IsByPerson = ahead.IsPerson && ahead.Gap < 4f;
            vehicle.Blocked = vehicle.IsByPerson && speed < 1.2f ? vehicle.Blocked + ThinkEvery : 0f;
            if (vehicle.Blocked > HornAfter && vehicle.HornIn <= 0f)
            {
                vehicle.HornIn = HornAgainSoonest + Dice() * (HornAgainLatest - HornAgainSoonest);
                HornSounded?.Invoke(vehicle);
            }

            // The Intelligent Driver Model (Treiber, Hennecke and Helbing).
            float quick = speed / Mathf.Max(0.3f, wanted), close = RoomBehind(slowest, vehicle) / Mathf.Max(0.05f, gap), closing = speed - slowest;
            float push = pull * (1f - Mathf.Max(quick * quick * quick * quick, close * close));
            if (speed > wanted) push = Mathf.Max(push, -2.5f);
            // What it takes to stop in time after all.
            float needed = closing > 0f ? closing * closing / (2f * Mathf.Max(0.1f, gap - 0.4f)) : 0f;
            if (needed > 2.2f) push = Mathf.Min(push, -needed);
            if (gap < 0.35f) push = -HardestBraking;
            vehicle.Acceleration = Mathf.Clamp(push, -HardestBraking, pull);
        }

        /// <summary>How many metres a driver likes to have to something that drives before him at this speed.</summary>
        static float RoomBehind(float speed, Vehicle vehicle) =>
            StandingGap + Mathf.Max(0f, vehicle.Speed * TimeGap + vehicle.Speed * (vehicle.Speed - speed) / (2f * Mathf.Sqrt(vehicle.Driver.Pull * Driver.Braking)));

        /// <summary>He has to stop there, if nothing nearer stops him.</summary>
        static void StopAt(float place, Vehicle vehicle, ref float gap)
        {
            float metres = place - vehicle.Front;
            if (metres < gap) gap = metres + StandingGap;
        }

        /// <summary>Vehicles that come towards each other are never in the same narrow place, and nobody enters one without room to leave it.</summary>
        void WaitAtNarrows(Vehicle vehicle, float look, ref float gap)
        {
            TrafficPlan.Wait[] waits = vehicle.Route.Plan.waits;
            while (vehicle.FirstHeld < vehicle.NextWait && vehicle.Rear > waits[vehicle.FirstHeld].to) vehicle.FirstHeld++;
            if (vehicle.NextWait == waits.Length || vehicle.Front + look < waits[vehicle.NextWait].from) return;

            if (MayEnter(vehicle, waits[vehicle.NextWait]))
            {
                vehicle.NextWait++;
                return;
            }

            StopAt(waits[vehicle.NextWait].from - 0.3f, vehicle, ref gap);
            // Makes room for whoever comes out.
            vehicle.IsWaiting = true;
        }

        bool MayEnter(Vehicle vehicle, TrafficPlan.Wait place)
        {
            // One after the other: a quick one may not book the place while a slow one in front of it still waits.
            foreach (Vehicle other in near)
            {
                if (IsBefore(other, vehicle, place)) return false;
            }

            float room = vehicle.Route.RoomUntil[vehicle.NextWait] - place.to - vehicle.Length - 1.6f;
            foreach (Vehicle other in Vehicles)
            {
                int wait = other.Route.WaitIn(place.zone);
                if (other == vehicle || wait < 0) continue;

                if (isAgainst[place.zone, vehicle.Route.Index, other.Route.Index])
                {
                    if (other.Holds(wait)) return false;
                    continue;
                }

                // The same way, in it or right behind it: needs room there too.
                if (other.NextWait != wait + 1 || other.Rear >= other.Route.RoomUntil[wait]) continue;
                // Who came out of a side road in front of somebody goes first after all.
                float left = other.Route.Plan.waits[wait].from - other.Front;
                if (left > 0f && place.from - vehicle.Front < left) continue;
                room -= other.Length + 1.6f;
            }

            return room >= 0f;
        }

        /// <summary>Whether another vehicle is on the last metres to a narrow place in front of this one and has not been let in yet.</summary>
        static bool IsBefore(Vehicle other, Vehicle vehicle, TrafficPlan.Wait place)
        {
            TrafficPlan.Wait[] waits = other.Route.Plan.waits;
            return other.NextWait < waits.Length && waits[other.NextWait].zone == place.zone && Mathf.Cos(other.Heading - vehicle.Heading) > 0f
                && vehicle.Route.Find(other.Spot, vehicle.Front, place.from + 1f, out _, out float sideways) && Mathf.Abs(sideways) < 1.5f;
        }

        /// <summary>Vehicles on the bigger road go first.</summary>
        void GiveWay(Vehicle vehicle, float look, ref float gap)
        {
            foreach (TrafficRoute.Joining join in vehicle.Route.Joins)
            {
                if (vehicle.Front > join.Meets + 0.6f || vehicle.Front + look < join.Stop) continue;
                if (IsSomebodyComing(join)) StopAt(vehicle.Front > join.Stop + 0.4f ? join.Meets : join.Stop, vehicle, ref gap);
            }
        }

        bool IsSomebodyComing(in TrafficRoute.Joining join)
        {
            foreach (Vehicle other in Vehicles)
            {
                if (other.Route.Index == join.Other && other.Rear < join.At + 3f && other.Front > join.At - Mathf.Max(12f, other.Speed * 4.5f)) return true;
            }

            return false;
        }

        /// <summary>A bus stops for its passengers.</summary>
        static void Halt(Vehicle vehicle, ref float gap)
        {
            if (!vehicle.MustHalt) return;

            float halt = vehicle.Route.Plan.halt, metres = halt - vehicle.Front;
            if (vehicle.Aim < -1f && metres < MissedStop)
            {
                vehicle.HasHalted = true;
                return;
            }

            if (metres < 60f) StopAt(halt, vehicle, ref gap);
            if (vehicle.HaltFor > 0f && vehicle.HaltFor <= ThinkEvery * 2f) vehicle.HasHalted = true;
            else if (vehicle.HaltFor <= 0f && vehicle.Speed < 0.1f && Mathf.Abs(metres) < 2.5f) vehicle.HaltFor = vehicle.Route.Plan.haltSeconds;
        }

        /// <summary>Moves over for those who come towards him, and overtakes on the highway.</summary>
        void PassOthers(Vehicle vehicle)
        {
            TrafficRoute route = vehicle.Route;
            float at = vehicle.At, front = vehicle.Front, room = route.RoomBetween(vehicle.Rear, front + vehicle.Speed * 0.7f), halt = vehicle.MustHalt ? route.Plan.halt : float.PositiveInfinity;
            if (halt - front < 45f && vehicle.Aim > -1f)
            {
                vehicle.Aim = room;
                return;
            }

            bool isHighway = route.IsHighway(at), mayOvertake = isHighway && !route.Plan.isFast, isNearGoal = Mathf.Min(route.Exit, halt) - front < OvertakingRoom;
            bool isOut = vehicle.Aim < -1f, isMeeting = vehicle.IsWaiting, isSlowAhead = false;
            vehicle.IsWaiting = false;
            vehicle.Beside = float.PositiveInfinity;
            foreach (Vehicle other in near)
            {
                if (Mathf.Cos(other.Heading - vehicle.Heading) > 0f) isSlowAhead |= mayOvertake && IsTooSlow(other, vehicle);
                else isMeeting |= !isHighway && other.Route != route && Vector2.Distance(other.Spot, vehicle.Spot) < 32f;
            }

            float aim = isMeeting ? room : 0f;
            if (mayOvertake)
            {
                // Out into the fast lane if it is free and nobody else is about to go there, and back again as soon as there is room.
                if (isOut) aim = (!isSlowAhead || isNearGoal) && IsLaneFree(vehicle, 0f, 5f, 8f) ? 0f : -LaneWidth;
                // Who has just come from a village road cannot see yet who follows on the highway.
                else if (isSlowAhead && !isNearGoal && route.IsHighway(at - Neighbours) && IsLaneFree(vehicle, -LaneWidth, 9f, 14f)) aim = -LaneWidth;
                if (aim < -1f && isNearGoal) vehicle.Beside = SpeedBeside(vehicle);
            }

            vehicle.Aim = aim;
        }

        /// <summary>Whether another vehicle in the own lane makes it worth to overtake, or to stay in the fast lane.</summary>
        static bool IsTooSlow(Vehicle other, Vehicle vehicle)
        {
            if (other.Speed >= vehicle.Driver.Speed * vehicle.Hurry - 1.5f) return false;
            if (!vehicle.Route.Find(other.Spot, vehicle.At - 5f, vehicle.Front + 60f, out float middle, out float sideways) || Mathf.Abs(sideways) >= 1.6f) return false;

            float gap = middle - other.Model.shape.middle - (other.At - other.Rear) - vehicle.Front;
            // Who stands right behind it cannot get out any more.
            return gap < 14f + vehicle.Speed * 2.2f && (vehicle.Aim < -1f ? middle + other.Model.shape.front > vehicle.At : gap > 7f);
        }

        /// <summary>Whether nobody is in a lane, or is about to go there, from so many metres behind the vehicle to so many before it.</summary>
        bool IsLaneFree(Vehicle vehicle, float lane, float behind, float before)
        {
            // A slow vehicle needs longer to change over.
            float speed = vehicle.Speed, seconds = Mathf.Clamp(11f - speed * 0.6f, 4f, 8f);
            foreach (Vehicle other in near)
            {
                float from = vehicle.Rear - (behind + Mathf.Max(0f, other.Speed - speed) * seconds), to = vehicle.Front + (before + Mathf.Max(0f, speed - other.Speed) * SlowDown), turn = TurnOf(other, vehicle);
                for (VehicleBody part = other; part != null; part = part.Trolley)
                {
                    foreach (Vector2 circle in part.Circles)
                    {
                        if (vehicle.Route.Find(circle, from, to, out _, out float sideways) && Mathf.Min(Mathf.Abs(sideways - lane), Mathf.Abs(sideways + turn - lane)) < 1.7f) return false;
                    }
                }
            }

            return true;
        }

        /// <summary>Speed of the slowest vehicle in the own lane beside one that overtakes. Infinite if there is none.</summary>
        float SpeedBeside(Vehicle vehicle)
        {
            float slowest = float.PositiveInfinity;
            foreach (Vehicle other in near)
            {
                float reach = 8f + other.Length / 2f;
                if (vehicle.Route.Find(other.Spot, vehicle.Rear - reach, vehicle.Front + reach, out _, out float sideways) && Mathf.Abs(sideways) < 1.7f) slowest = Mathf.Min(slowest, other.Speed);
            }

            return slowest;
        }

        Sight LookAhead(Vehicle vehicle, float look)
        {
            var sight = new Sight { Gap = float.PositiveInfinity };
            LookAtVehicles(vehicle, look, ref sight);
            if (sight.IsTight && !vehicle.IsSqueezing) Squeezed++;
            vehicle.IsSqueezing = sight.IsTight;
            LookAtWalkers(vehicle, look, ref sight);
            return sight;
        }

        void LookAtVehicles(Vehicle vehicle, float look, ref Sight sight)
        {
            float front = vehicle.Front;
            // After a while of standing in front of each other somebody has to squeeze past.
            float margin = vehicle.Stuck > Patience ? Margin - Mathf.Min(0.7f, (vehicle.Stuck - Patience) * 0.12f) : Margin;
            foreach (Vehicle other in near)
            {
                if (Vector2.Distance(other.Spot, vehicle.Spot) > look + 16f) continue;

                float along = Mathf.Max(0f, other.Speed * Mathf.Cos(other.Heading - vehicle.Heading)), turn = Mathf.Clamp(TurnOf(other, vehicle), -1.2f, 1.2f);
                for (VehicleBody part = other; part != null; part = part.Trolley)
                {
                    float radius = part.Model.shape.width / 2f;
                    foreach (Vector2 circle in part.Circles)
                    {
                        if (!vehicle.Route.Find(circle, front - radius, front + look, out float at, out float sideways)) continue;

                        float gap = at - radius - front, side = sideways - (gap > 0f ? vehicle.SidewaysAfter(gap + 1f) : vehicle.Sideways);
                        float away = (gap > 0f ? Mathf.Min(Mathf.Abs(side), Mathf.Abs(side + turn)) : Mathf.Abs(side)) - vehicle.HalfWidth - radius;
                        if (away > Margin) continue;
                        if (away > margin)
                        {
                            sight.IsTight = true;
                            continue;
                        }

                        // Side by side already: whoever is further ahead goes on.
                        if (gap >= sight.Gap || (gap < -0.3f && other.Id > vehicle.Id)) continue;
                        sight.Gap = Mathf.Max(0f, gap);
                        sight.Speed = along;
                    }
                }
            }
        }

        void LookAtWalkers(Vehicle vehicle, float look, ref Sight sight)
        {
            float front = vehicle.Front;
            foreach (Walker walker in Walkers)
            {
                Vector3 offset = walker.Position - vehicle.Position;
                if (Mathf.Abs(offset.x) > look + 8f || Mathf.Abs(offset.z) > look + 8f) continue;
                if (!vehicle.Route.Find(new Vector2(walker.Position.x, walker.Position.z), front - 0.4f, front + look, out float at, out float sideways)) continue;

                // While it moves over, its back passes them elsewhere than its front.
                float gap = at - walker.Radius - front - 0.8f, first = vehicle.SidewaysAfter(Mathf.Max(0f, gap)), last = vehicle.SidewaysAfter(Mathf.Max(0f, gap) + vehicle.Length + walker.Radius * 2f);
                float beside = Mathf.Max(0f, Mathf.Max(Mathf.Min(first, last) - sideways, sideways - Mathf.Max(first, last))) - vehicle.HalfWidth - walker.Radius;
                if (beside >= 1f || Mathf.Abs(vehicle.Route.HeightAt(at) - walker.Position.y) > SameLevel) continue;

                sight.IsPersonNear = true;
                if (beside >= PersonMargin || gap >= sight.Gap) continue;
                sight.Gap = Mathf.Max(0f, gap);
                sight.Speed = 0f;
                sight.IsPerson = true;
            }
        }

        /// <summary>How far another vehicle that goes the same way is about to move over, positive to the left.</summary>
        static float TurnOf(Vehicle other, Vehicle vehicle) => Mathf.Cos(other.Heading - vehicle.Heading) > 0.7f ? other.Aim - other.Sideways : 0f;
    }
}
