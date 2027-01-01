using System;
using System.Collections.Generic;
using UnityEngine;
using Random = UnityEngine.Random;

namespace Panwadi
{
    /// <summary>
    /// The birds of the village: flocks that fly over, pigeons and kites that circle, birds on wires and poles, and birds that look
    /// for food on the ground and fly up when the player comes near. They rest from dusk to dawn, and most of them when it rains.
    /// Keep in step with src/birds.js of the phone preview.
    /// </summary>
    public sealed class BirdManager : MonoBehaviour
    {
        const float FullTurn = 2f * Mathf.PI;
        // Metres. Flocks appear and vanish this far from the player, too small to be seen.
        const float FarAway = 230f;
        // Whoever moves this far at once has not walked but travelled, and everything around him is new.
        const float Journey = 50f;
        // The middle of a circle moves along with him when he gets this far away, and so fast.
        const float CircleNear = 70f, CircleSpeed = 7f;
        const float TooFarToSit = 110f, TooFarToFeed = 45f;
        // Closer than this he frightens them.
        const float ShyOnWire = 7f, ShyOnGround = 5.5f;
        // Small birds this far away are hardly seen any more.
        const float Vanishing = 60f;
        // Higher than any roof, so that a place inside a house is not taken for open ground.
        const float AboveRoofs = 30f;
        // A hop on the ground: seconds, and metres per second.
        const float HopTime = 0.35f, HopSpeed = 0.5f;
        // Hours of the day.
        const float Dawn = 6.2f, Dusk = 18.5f;
        // Seconds. When the game stops for a moment, no bird may shoot past its goal and into the ground.
        const float LongestStep = 0.1f;
        // Share of the heaviest rain.
        const float TooWet = 0.3f;

        // Nearest and farthest distance from the player: where birds sit, where they come from when he has walked on, and where they look for food.
        static readonly Vector2 SitNear = new Vector2(10f, 55f);
        static readonly Vector2 SitAhead = new Vector2(60f, 105f);
        static readonly Vector2 FeedNear = new Vector2(9f, 24f);
        static readonly int PoseId = Shader.PropertyToID("_Pose");

        [SerializeField] Transform player;
        [SerializeField] DayCycle day;
        [SerializeField] WeatherController weather;
        [SerializeField] Terrain ground;
        [SerializeField] BirdPerches perches;
        [Tooltip("birds.json with the meshes of all birds.")]
        [SerializeField] TextAsset shapes;
        [Tooltip("Uses the shader \"Panwadi/Bird\" and has GPU instancing switched on.")]
        [SerializeField] Material material;
        [Tooltip("Layers that birds stand on and that hide them. The player must not be on any of them.")]
        [SerializeField] LayerMask solids = Physics.DefaultRaycastLayers;

        List<Kind> kinds;
        Flock[] flocks;
        Circle[] circles;
        Bird[] sitting;
        Visit[] visits;

        // The same for all birds in one frame.
        Vector3 playerSpot;
        Vector3 lastPlayerSpot = Vector3.positiveInfinity;
        bool hasTravelled;
        bool isResting;
        bool isTooWet;

        /// <summary>All birds of one kind. They share a mesh and are drawn in one go.</summary>
        sealed class Kind
        {
            readonly BirdShape shape;
            readonly List<Bird> birds = new List<Bird>();
            readonly MaterialPropertyBlock properties = new MaterialPropertyBlock();
            Matrix4x4[] placements;
            Vector4[] poses;
            int shown;

            public Kind(BirdShape shape) => this.shape = shape;

            public string Name => shape.Name;

            public Bird[] Add(int count)
            {
                var added = new Bird[count];
                for (int i = 0; i < count; i++) added[i] = new Bird(shape);
                birds.AddRange(added);
                // Room for all of them from the start: a MaterialPropertyBlock keeps the first length of an array.
                placements = new Matrix4x4[birds.Count];
                poses = new Vector4[birds.Count];
                return added;
            }

            public void Pose(float seconds)
            {
                shown = 0;
                foreach (Bird bird in birds)
                {
                    if (!bird.IsShown) continue;

                    bird.BeatWings(seconds);
                    placements[shown] = bird.Placement;
                    poses[shown++] = bird.Pose;
                }

                if (shown > 0) properties.SetVectorArray(PoseId, poses);
            }

            public void Draw(Material material)
            {
                if (shown > 0) Graphics.RenderMeshInstanced(new RenderParams(material) { matProps = properties }, shape.Mesh, 0, placements, shown);
            }
        }

        /// <summary>Birds that fly over together, from far away on one side to far away on the other.</summary>
        sealed class Flock
        {
            public Bird[] Birds;
            /// <summary>Lowest and highest flight in metres above the ground.</summary>
            public Vector2 Height;
            /// <summary>How far apart they are, in metres.</summary>
            public float Spread;
            /// <summary>Shortest and longest time between two flights, in seconds.</summary>
            public Vector2 Pause;
            /// <summary>In a slanting line instead of a loose bunch.</summary>
            public bool IsLine;

            public Vector3 From, To;
            public float Heading, Travelled, Wait;
        }

        /// <summary>Birds that go round and round above the houses.</summary>
        sealed class Circle
        {
            public Bird[] Birds;
            public float Height, Radius, Spread;
            /// <summary>Kites hardly beat their wings and stay apart from each other.</summary>
            public bool IsGliding;

            public Vector3 Centre;
            public float Turn;
        }

        /// <summary>Birds that come down together to pick up grains.</summary>
        sealed class Visit
        {
            public Bird[] Birds;
            public Vector3 Spot;
            public bool HasSpot, IsLeaving;
            public float Wait;
        }

        void Awake()
        {
            kinds = BirdShapes.Load(shapes).ConvertAll(shape => new Kind(shape));
            flocks = new[]
            {
                new Flock { Birds = Create("parakeet", 13), Height = new Vector2(8f, 15f), Spread = 3f, Pause = new Vector2(5f, 22f) },
                new Flock { Birds = Create("egret", 5), Height = new Vector2(16f, 30f), Spread = 5f, Pause = new Vector2(30f, 80f), IsLine = true }
            };
            circles = new[]
            {
                new Circle { Birds = Create("pigeon", 9), Height = 15f, Radius = 26f, Spread = 4f },
                new Circle { Birds = Create("kite", 2), Height = 42f, Radius = 34f, Spread = 16f, IsGliding = true }
            };
            var onWires = new List<Bird>();
            onWires.AddRange(Create("crow", 6));
            onWires.AddRange(Create("parakeet", 4));
            onWires.AddRange(Create("myna", 4));
            sitting = onWires.ToArray();
            visits = new[] { new Visit { Birds = Create("sparrow", 7) }, new Visit { Birds = Create("myna", 3) }, new Visit { Birds = Create("pigeon", 5) } };

            // Not everything at once.
            foreach (Flock flock in flocks) flock.Wait = 2f + Random.Range(0f, flock.Pause.x);
            foreach (Circle circle in circles) circle.Turn = Random.Range(0f, FullTurn);
            foreach (Visit visit in visits) visit.Wait = Random.Range(0f, 3f);
        }

        Bird[] Create(string kindName, int count)
        {
            Kind kind = kinds.Find(candidate => candidate.Name == kindName);
            if (kind == null) throw new InvalidOperationException($"{shapes.name}.json has no bird called \"{kindName}\".");
            return kind.Add(count);
        }

        void Update()
        {
            // While the game is paused the birds stay where they are, but they must still be drawn.
            if (Time.deltaTime > 0f) Move(Mathf.Min(Time.deltaTime, LongestStep));
            foreach (Kind kind in kinds) kind.Draw(material);
        }

        void Move(float seconds)
        {
            playerSpot = player.position;
            hasTravelled = FlatDistance(lastPlayerSpot, playerSpot) >= Journey;
            lastPlayerSpot = playerSpot;
            isResting = day.Hour < Dawn || day.Hour > Dusk;
            isTooWet = weather.Rain > TooWet;

            foreach (Flock flock in flocks) FlyOver(flock, seconds);
            foreach (Circle circle in circles) FlyRound(circle, seconds);
            foreach (Bird bird in sitting) Sit(bird, seconds);
            foreach (Visit visit in visits) Feed(visit, seconds);
            foreach (Kind kind in kinds) kind.Pose(seconds);
        }

        void FlyOver(Flock flock, float seconds)
        {
            if (hasTravelled && flock.Wait <= 0f)
            {
                flock.Wait = 3f;
                Hide(flock.Birds);
            }

            if (flock.Wait > 0f)
            {
                flock.Wait -= seconds;
                if (flock.Wait > 0f) return;

                if (isResting || isTooWet)
                {
                    flock.Wait = 5f;
                    return;
                }

                SetOut(flock);
            }

            float length = Vector3.Distance(flock.From, flock.To);
            Vector3 right = Direction(flock.Heading + FullTurn / 4f);
            flock.Travelled += flock.Birds[0].Shape.Speed * seconds;
            foreach (Bird bird in flock.Birds)
            {
                float wave = flock.Travelled * 0.05f + bird.Seed * 3f;
                float ahead = (flock.Travelled + bird.Place.z + Mathf.Sin(wave) * 0.8f) / length;
                float aside = bird.Place.x + Mathf.Sin(wave * 0.7f) * 1.1f + Mathf.Sin(ahead * 5f + flock.From.y) * 9f;
                float up = bird.Place.y + Mathf.Sin(wave * 1.3f) * 0.5f;
                Vector3 spot = Vector3.LerpUnclamped(flock.From, flock.To, ahead) + right * aside + Vector3.up * up;
                if (bird.IsShown) bird.MoveTo(spot, seconds);
                else bird.Appear(spot, false);

                // Parakeets beat their wings in bursts.
                bird.Effort = flock.IsLine ? 1f : 0.55f + 0.45f * Mathf.Sign(Mathf.Sin(wave * 6f));
            }

            if (flock.Travelled < length) return;

            flock.Wait = Between(flock.Pause);
            Hide(flock.Birds);
        }

        void SetOut(Flock flock)
        {
            flock.Heading = Random.Range(0f, FullTurn);
            flock.Travelled = 0f;
            Vector3 ahead = Direction(flock.Heading) * FarAway, middle = playerSpot + Direction(flock.Heading + FullTurn / 4f) * Random.Range(-25f, 25f);
            middle.y = GroundHeight(playerSpot) + Between(flock.Height);
            flock.From = middle - ahead + Vector3.up * 6f;
            flock.To = middle + ahead;
            for (int i = 0; i < flock.Birds.Length; i++)
            {
                Vector3 place = flock.IsLine
                    ? new Vector3(i * 0.45f, Random.Range(0f, 0.2f), i * -0.55f)
                    : new Vector3(Random.Range(-1f, 1f), Random.Range(-0.35f, 0.35f), Random.Range(-2.4f, 0f));
                flock.Birds[i].Place = place * flock.Spread;
                flock.Birds[i].Heading = flock.Heading;
            }
        }

        /// <summary>The circle moves along with the player, and leaves in the evening and when it rains.</summary>
        void FlyRound(Circle circle, float seconds)
        {
            bool isLeaving = isResting || isTooWet;
            if (hasTravelled) circle.Centre = playerSpot + Direction(Random.Range(0f, FullTurn)) * (isLeaving ? FarAway : Random.Range(25f, 50f));

            float away = FlatDistance(circle.Centre, playerSpot);
            Vector3 towardsHim = playerSpot - circle.Centre;
            towardsHim.y = 0f;
            if (isLeaving) circle.Centre -= towardsHim.normalized * (CircleSpeed * seconds);
            else if (away > CircleNear) circle.Centre += towardsHim.normalized * (CircleSpeed * seconds);

            float height = GroundHeight(circle.Centre) + circle.Height;
            circle.Centre.y = hasTravelled ? height : Mathf.Lerp(circle.Centre.y, height, 0.5f * seconds);
            if (away > FarAway)
            {
                // Out there it waits for the morning or for better weather.
                if (isLeaving) circle.Centre += towardsHim * (1f - FarAway / away);
                Hide(circle.Birds);
                return;
            }

            circle.Turn += circle.Birds[0].Shape.Speed / circle.Radius * seconds;
            for (int i = 0; i < circle.Birds.Length; i++)
            {
                Bird bird = circle.Birds[i];
                float angle = circle.Turn - (circle.IsGliding ? i * 2.4f : i * circle.Spread * 0.3f / circle.Radius), wave = circle.Turn * 1.7f + bird.Seed;
                float radius = circle.Radius + (Mathf.Sin(wave) * 0.5f + (i % 3 - 1) * 0.4f) * circle.Spread;
                float up = Mathf.Sin(wave * 0.6f) * circle.Spread * 0.3f + i % 4 * 0.5f;
                Vector3 spot = circle.Centre + new Vector3(Mathf.Cos(angle) * radius, up, -Mathf.Sin(angle) * radius);
                if (bird.IsShown && !hasTravelled)
                {
                    bird.MoveTo(spot, seconds);
                }
                else
                {
                    bird.Appear(spot, false);
                    bird.Heading = angle + FullTurn / 2f;
                }

                if (circle.IsGliding) bird.Bank = 0.35f;
                bird.Effort = circle.IsGliding ? Mathf.Max(0f, Mathf.Sin(circle.Turn * 1.3f + i * 2f) * 4f - 3f) : 0.4f + 0.6f * Mathf.Max(0f, Mathf.Sin(circle.Turn * 5f + bird.Seed));
            }
        }

        /// <summary>On a wire or a pole, until he comes near or it gets bored.</summary>
        void Sit(Bird bird, float seconds)
        {
            float away = FlatDistance(bird.Position, playerSpot);
            if (bird.Perch < 0 || away > TooFarToSit)
            {
                bird.Perch = FreePerch(bird, hasTravelled ? SitNear : SitAhead);
                bird.IsShown = false;
                if (bird.Perch < 0) return;

                bird.Appear(perches.Spots[bird.Perch], true);
                bird.IsSitting = true;
                bird.Wait = Random.Range(15f, 65f);
                bird.Heading = Random.Range(0f, FullTurn);
            }

            if (bird.IsSitting)
            {
                bird.Rest(0.55f, seconds);
                if (!isResting) bird.Wait -= seconds;
                if (bird.Wait > 0f && (away > ShyOnWire || bird.Position.y - playerSpot.y > 5f)) return;

                int next = FreePerch(bird, SitNear);
                if (next < 0)
                {
                    bird.Wait = 5f;
                    return;
                }

                // First up, then over there.
                bird.Perch = next;
                bird.IsSitting = false;
                bird.Rise = Mathf.Max(bird.Position.y, perches.Spots[next].y) + Random.Range(1.5f, 4.5f);
                bird.Velocity = Vector3.up * 2f;
                return;
            }

            Vector3 perch = perches.Spots[bird.Perch], target = perch;
            float left = FlatDistance(perch, bird.Position);
            if (left > 6f) target.y = bird.Rise;
            bird.Effort = 1f;
            if (bird.FlyTo(target, Mathf.Clamp(left * 1.4f, 1.6f, bird.Shape.Speed), seconds, left > 6f ? 1.6f : 5f) > 0.25f) return;

            bird.Position = perch;
            bird.IsSitting = true;
            bird.Wait = Random.Range(15f, 75f);
        }

        /// <summary>The number of a perch at this distance from the player where no other bird is, or -1.</summary>
        int FreePerch(Bird bird, Vector2 distances)
        {
            for (int i = 0; i < 40; i++)
            {
                int perch = Random.Range(0, perches.Spots.Length);
                float away = FlatDistance(perches.Spots[perch], playerSpot);
                if (away > distances.x && away < distances.y && !IsTaken(perch, bird)) return perch;
            }

            return -1;
        }

        bool IsTaken(int perch, Bird bird)
        {
            foreach (Bird other in sitting)
            {
                if (other != bird && other.Perch == perch) return true;
            }

            return false;
        }

        /// <summary>A few birds come down ahead of him, and fly up when he comes.</summary>
        void Feed(Visit visit, float seconds)
        {
            bool mustLeave = isResting || isTooWet;
            if (hasTravelled)
            {
                visit.HasSpot = false;
                Hide(visit.Birds);
            }

            if (!visit.HasSpot)
            {
                visit.Wait -= seconds;
                if (visit.Wait > 0f) return;

                visit.Wait = 2f;
                if (!mustLeave) ComeDown(visit);
                return;
            }

            float away = FlatDistance(visit.Spot, playerSpot);
            if (!visit.IsLeaving && (mustLeave || away < ShyOnGround || away > TooFarToFeed)) FlyUp(visit);

            bool isAnyLeft = false;
            foreach (Bird bird in visit.Birds)
            {
                if (!bird.IsShown) continue;

                if (bird.IsDown) Peck(bird, visit.Spot, seconds);
                else if (visit.IsLeaving) FlyOff(bird, seconds);
                else Land(bird, seconds);
                isAnyLeft |= bird.IsShown;
            }

            if (isAnyLeft) return;

            visit.HasSpot = false;
            visit.Wait = Random.Range(4f, 12f);
        }

        void ComeDown(Visit visit)
        {
            visit.HasSpot = FindOpenGround(out visit.Spot);
            if (!visit.HasSpot) return;

            visit.IsLeaving = false;
            // From behind the spot, as he sees it.
            float angle = HeadingTo(playerSpot, visit.Spot) + Random.Range(-1f, 1f);
            foreach (Bird bird in visit.Birds)
            {
                bird.Place = Beside(visit.Spot, new Vector3(Random.Range(-1.5f, 1.5f), 0f, Random.Range(-1.5f, 1.5f)));
                bird.Appear(bird.Place + Direction(angle) * 65f + Vector3.up * Random.Range(14f, 16f), false);
                bird.Heading = angle + FullTurn / 2f;
                bird.IsDown = false;
            }
        }

        /// <summary>High up until it is nearly there, then steeply down.</summary>
        void Land(Bird bird, float seconds)
        {
            float left = FlatDistance(bird.Position, bird.Place);
            Vector3 target = bird.Place + Vector3.up * Mathf.Clamp((left - 0.6f) * 0.9f, 0f, 13f);
            bird.Effort = 1f;
            if (bird.FlyTo(target, Mathf.Clamp(left * 1.3f, 1.2f, bird.Shape.Speed), seconds, 4f) > 0.15f) return;

            bird.Position = bird.Place;
            bird.Velocity = Vector3.zero;
            bird.IsDown = true;
            bird.Wait = Random.Range(0f, 1f);
            bird.Hop = 0f;
        }

        /// <summary>Pecks with the whole body, and hops a little further now and then.</summary>
        void Peck(Bird bird, Vector3 middle, float seconds)
        {
            // Before it hops it looks up for a moment.
            bird.Rest(bird.Wait > 0.35f ? -0.75f * Mathf.Max(0f, Mathf.Sin(bird.Wait * 9f)) : 0f, seconds);

            if (bird.Hop > 0f)
            {
                bird.Hop = Mathf.Max(0f, bird.Hop - seconds);
                bird.Position = Vector3.Lerp(bird.Place, bird.HopStart, bird.Hop / HopTime) + Vector3.up * (0.03f * Mathf.Abs(Mathf.Sin(bird.Hop * 20f)));
            }

            bird.Wait -= seconds;
            if (bird.Wait > 0f) return;

            bird.Wait = Random.Range(0.8f, 2.8f);
            // Back to the others when it has gone too far.
            bird.Heading = FlatDistance(bird.Position, middle) > 2f ? HeadingTo(bird.Position, middle) : bird.Heading + Random.Range(-1.2f, 1.2f);
            bird.Hop = HopTime;
            bird.HopStart = bird.Position;
            bird.Place = Beside(bird.Position, Direction(bird.Heading) * (HopSpeed * HopTime));
        }

        /// <summary>One after the other they flee, away from the player.</summary>
        void FlyUp(Visit visit)
        {
            visit.IsLeaving = true;
            Vector3 refuge = visit.Spot + Direction(HeadingTo(playerSpot, visit.Spot) + Random.Range(-0.5f, 0.5f)) * 85f;
            foreach (Bird bird in visit.Birds)
            {
                bird.IsDown = false;
                bird.Wait = Random.Range(0f, 0.35f);
                bird.Airborne = 0f;
                bird.Place = refuge + new Vector3(Mathf.Sin(bird.Seed) * 6f, Random.Range(20f, 26f), Mathf.Cos(bird.Seed * 2f) * 6f);
            }
        }

        /// <summary>Steeply up until it is above the roofs, then away until he can no longer see it.</summary>
        void FlyOff(Bird bird, float seconds)
        {
            bird.Wait -= seconds;
            if (bird.Wait > 0f) return;

            bird.Airborne += seconds;
            bird.Effort = 1f;
            bool isRising = bird.Airborne < 1.2f;
            Vector3 target = bird.Place;
            if (isRising)
            {
                target = Vector3.Lerp(bird.Position, bird.Place, 0.06f);
                target.y = bird.Position.y + 7f;
            }

            float left = bird.FlyTo(target, bird.Shape.Speed * Mathf.Clamp(bird.Airborne * 2f, 0.5f, 1f), seconds, 5f);
            if (isRising || left > 6f) return;

            if (FlatDistance(bird.Position, playerSpot) > Vanishing) bird.IsShown = false;
            else bird.Place += bird.Velocity * 4f;
        }

        /// <summary>A free spot on the ground ahead of the player, where he can see it.</summary>
        bool FindOpenGround(out Vector3 spot)
        {
            // The railway bank is the highest kind of ground. What stands higher above the terrain is a roof.
            const float mostUpOrDown = 2f, highestBank = 0.6f;
            spot = default;
            float heading = player.eulerAngles.y * Mathf.Deg2Rad;
            for (int i = 0; i < 20; i++)
            {
                Vector3 above = playerSpot + Direction(heading + Random.Range(-0.8f, 0.8f)) * Between(FeedNear) + Vector3.up * AboveRoofs;
                if (!Physics.Raycast(above, Vector3.down, out RaycastHit hit, AboveRoofs + mostUpOrDown, solids & VehicleManager.AllButVehicles, QueryTriggerInteraction.Ignore)) continue;

                spot = hit.point;
                if (hit.distance > AboveRoofs - mostUpOrDown && spot.y - GroundHeight(spot) < highestBank && IsFree(spot) && IsInSight(spot)) return true;
            }

            return false;
        }

        /// <summary>Whether there is room for a few birds: nothing in the way for 1.9 metres to the north, east, south and west.</summary>
        bool IsFree(Vector3 spot)
        {
            const float reach = 1.5f, radius = 0.4f;
            Vector3 middle = spot + Vector3.up * 0.9f;
            return !Physics.CheckCapsule(middle + Vector3.left * reach, middle + Vector3.right * reach, radius, solids, QueryTriggerInteraction.Ignore)
                && !Physics.CheckCapsule(middle + Vector3.back * reach, middle + Vector3.forward * reach, radius, solids, QueryTriggerInteraction.Ignore);
        }

        bool IsInSight(Vector3 spot) => !Physics.Linecast(playerSpot + Vector3.up * 1.5f, spot + Vector3.up * 0.5f, solids, QueryTriggerInteraction.Ignore);

        /// <summary>A place on the ground a little way from this one, or this one if a wall is in between.</summary>
        Vector3 Beside(Vector3 spot, Vector3 way)
        {
            Vector3 knee = spot + Vector3.up * 0.5f;
            return Physics.Linecast(knee, knee + way, solids, QueryTriggerInteraction.Ignore) ? spot : OnGround(spot + way);
        }

        /// <summary>The same place at the height of the ground, or of the road that covers it. The roof of a vehicle that passes is no ground.</summary>
        Vector3 OnGround(Vector3 place) =>
            Physics.Raycast(place + Vector3.up, Vector3.down, out RaycastHit hit, 3f, solids & VehicleManager.AllButVehicles, QueryTriggerInteraction.Ignore) ? hit.point : place;

        /// <summary>Height of the bare terrain. Roads are only a little higher.</summary>
        float GroundHeight(Vector3 spot) => ground.transform.position.y + ground.SampleHeight(spot);

        static void Hide(Bird[] birds)
        {
            foreach (Bird bird in birds) bird.IsShown = false;
        }

        static float FlatDistance(Vector3 a, Vector3 b) => new Vector2(a.x - b.x, a.z - b.z).magnitude;

        static float Between(Vector2 range) => Random.Range(range.x, range.y);

        static Vector3 Direction(float heading) => new Vector3(Mathf.Sin(heading), 0f, Mathf.Cos(heading));

        static float HeadingTo(Vector3 from, Vector3 to) => Mathf.Atan2(to.x - from.x, to.z - from.z);
    }
}
