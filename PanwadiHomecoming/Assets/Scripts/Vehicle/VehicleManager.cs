using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// The vehicles of the village: lets them drive, puts the parked ones in their places, and keeps the player and the camera out of all of them. VehicleRenderer draws them.
    /// It comes before the player moves, and he comes before the camera, so that both know where the vehicles are in this frame.
    /// Keep in step with src/vehicles.js and src/solids.js of the phone preview.
    /// </summary>
    [DefaultExecutionOrder(-10)]
    public sealed class VehicleManager : MonoBehaviour
    {
        /// <summary>
        /// The boxes around the vehicles are on a layer of their own. The player and the camera bump into them,
        /// but they must not be taken for the ground or a roof: they are higher than most vehicles, and they move.
        /// </summary>
        public const int Layer = 8;
        /// <summary>For rays that look for the ground or a roof.</summary>
        public const int AllButVehicles = Physics.DefaultRaycastLayers & ~(1 << Layer);

        // Metres. All roads lie between so far above and so far below the origin of the map.
        const float HighestRoad = 50f;
        // So many boxes follow the vehicles under way that are closest to the player. The camera is never further away from him than 4 metres.
        const int MovingBoxes = 8;
        const float BoxReach = 6f;
        // Metres. The player keeps his distance by himself, but not to the millimetre.
        const float Touching = 0.005f;
        // Whoever is pushed away from one vehicle may touch another, so it takes some rounds to find room for him.
        const int Rounds = 5;
        // Two-wheelers lean on their stands, in radians to the left.
        const float OnStand = 0.16f;

        [Tooltip("The files of all models, also of the trolley.")]
        [SerializeField] TextAsset[] models;
        [SerializeField] TrafficPlan plan;
        [SerializeField] PlayerController player;
        [SerializeField] DayCycle day;
        [SerializeField] Terrain ground;
        [Tooltip("Vehicles stand on the ground and on the colliders below these two objects of the map, and on nothing else.")]
        [SerializeField] Transform roads;
        [SerializeField] Transform railway;

        readonly BoxCollider[] boxes = new BoxCollider[MovingBoxes];
        // What is closest to the player, and how far away it is.
        readonly VehicleBlock[] nearest = new VehicleBlock[MovingBoxes];
        readonly float[] distances = new float[MovingBoxes];
        int count;

        readonly RaycastHit[] hits = new RaycastHit[32];
        HashSet<Collider> surfaces;
        CharacterController body;

        /// <summary>Everything that is under way. Ready after the Start of this script, which comes before those of the others.</summary>
        public Traffic Traffic { get; private set; }

        /// <summary>In the order of the plan. They are not in Traffic.Vehicles.</summary>
        public VehicleBody[] Parked { get; private set; }

        /// <summary>In the order of the files.</summary>
        public VehicleShape[] Shapes { get; private set; }

        /// <summary>Called by the scene builder with the files of all models.</summary>
        public void SetUp(TextAsset[] models) => this.models = models;

        void Start()
        {
            body = player.GetComponent<CharacterController>();
            surfaces = new HashSet<Collider>(roads.GetComponentsInChildren<Collider>());
            surfaces.UnionWith(railway.GetComponentsInChildren<Collider>());

            Shapes = Array.ConvertAll(models, VehicleShapes.Load);
            Traffic = new Traffic(plan, Array.ConvertAll(Shapes, shape => shape.Model), RoadHeight, new System.Random());
            Parked = new VehicleBody[plan.parked.Length];
            for (int i = 0; i < Parked.Length; i++)
            {
                Parked[i] = Park(plan.parked[i], i);
                Place(CreateBox($"Parked_{i}"), new VehicleBlock(Parked[i], false));
            }

            for (int i = 0; i < boxes.Length; i++)
            {
                boxes[i] = CreateBox($"Moving_{i}");
                boxes[i].enabled = false;
                // Tells Unity that it will move.
                boxes[i].gameObject.AddComponent<Rigidbody>().isKinematic = true;
            }
        }

        void Update()
        {
            // The game is paused.
            if (Time.deltaTime <= 0f) return;

            Traffic.Update(Time.deltaTime, player.transform.position, day.Darkness);
            FindNearest();
            MakeRoom();
            MoveBoxes();
        }

        /// <summary>Height of the ground, or of the road, bridge or railway bank above it.</summary>
        float RoadHeight(float east, float north)
        {
            var above = new Vector3(east, HighestRoad, north);
            float highest = ground.transform.position.y + ground.SampleHeight(above);
            int found = Physics.RaycastNonAlloc(above, Vector3.down, hits, 2f * HighestRoad, Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore);
            for (int i = 0; i < found; i++)
            {
                if (surfaces.Contains(hits[i].collider)) highest = Mathf.Max(highest, hits[i].point.y);
            }

            return highest;
        }

        /// <summary>Stands with all wheels on the ground.</summary>
        VehicleBody Park(TrafficPlan.Parked place, int number)
        {
            VehicleModel model = Traffic.ModelOf(place.kind, number * 0.618f % 1f);
            VehicleModel.Shape shape = model.shape;
            var parked = new VehicleBody(model) { Colour = number * 7 + 3, Heading = place.heading * Mathf.Deg2Rad, Lean = model.IsTwoWheeler ? -OnStand : 0f };

            // Where the wheels are, or for a trolley its axle and its leg.
            float length = Mathf.Max(1f, shape.axles > 0f ? shape.axles : shape.pull);
            Vector2 ahead = new Vector2(Mathf.Sin(parked.Heading), Mathf.Cos(parked.Heading)) * (length / 2f), left = new Vector2(-Mathf.Cos(parked.Heading), Mathf.Sin(parked.Heading)) * (shape.width / 2f);
            float front = HeightBeside(ahead), back = HeightBeside(-ahead), leftSide = HeightBeside(left), rightSide = HeightBeside(-left);
            parked.Position = new Vector3(place.x, (front + back + leftSide + rightSide) / 4f, place.z);
            parked.Pitch = Mathf.Atan2(front - back, length);
            parked.Roll = Mathf.Atan2(leftSide - rightSide, shape.width);
            parked.PlaceCircles();
            return parked;

            float HeightBeside(Vector2 way) => RoadHeight(place.x + way.x, place.z + way.y);
        }

        /// <summary>Measures the boxes of the vehicles under way that are closest to the player.</summary>
        void FindNearest()
        {
            count = 0;
            Vector2 spot = OnMap(player.transform.position);
            foreach (Vehicle vehicle in Traffic.Vehicles)
            {
                for (VehicleBody part = vehicle; part != null; part = part.Trolley)
                {
                    var block = new VehicleBlock(part, part != vehicle);
                    float distance = block.Probe(spot, out _);
                    if (distance > BoxReach || count == MovingBoxes && distance >= distances[count - 1]) continue;

                    int rank = count < MovingBoxes ? count++ : count - 1;
                    for (; rank > 0 && distances[rank - 1] > distance; rank--)
                    {
                        distances[rank] = distances[rank - 1];
                        nearest[rank] = nearest[rank - 1];
                    }

                    distances[rank] = distance;
                    nearest[rank] = block;
                }
            }
        }

        /// <summary>Pushes the player out of the way of the vehicles that touch him. Where he has no room he stays, and they drive through him.</summary>
        void MakeRoom()
        {
            Vector3 feet = player.transform.position;
            Vector2 start = OnMap(feet), spot = start;
            float radius = body.radius + body.skinWidth;
            for (int round = 0; round < Rounds; round++)
            {
                bool isFree = true;
                for (int i = 0; i < count; i++)
                {
                    if (!IsBeside(nearest[i], feet.y)) continue;

                    float overlap = radius - nearest[i].Probe(spot, out Vector2 way);
                    if (overlap <= Touching) continue;

                    spot += way * overlap;
                    isFree = false;
                }

                if (!isFree) continue;

                if (spot != start) player.PushAside(new Vector3(spot.x - start.x, 0f, spot.y - start.y));
                return;
            }
        }

        /// <summary>Unity only knows where they are after this. It comes after the player has made room, because inside of a box he could not move at all.</summary>
        void MoveBoxes()
        {
            Vector3 feet = player.transform.position;
            for (int i = 0; i < boxes.Length; i++)
            {
                // The same goes for a box that he has no room to get away from.
                bool isUseful = i < count && !(IsBeside(nearest[i], feet.y) && nearest[i].Probe(OnMap(feet), out _) < body.radius);
                boxes[i].enabled = isUseful;
                if (isUseful) Place(boxes[i], nearest[i]);
            }

            Physics.SyncTransforms();
        }

        /// <summary>Whether the player bumps into this box, and does not stand on it or below it.</summary>
        bool IsBeside(in VehicleBlock block, float feet) => block.Top > feet + body.stepOffset && block.Bottom < feet + body.height;

        BoxCollider CreateBox(string name)
        {
            var box = new GameObject(name) { layer = Layer };
            box.transform.SetParent(transform, false);
            return box.AddComponent<BoxCollider>();
        }

        static void Place(BoxCollider box, in VehicleBlock block)
        {
            box.transform.SetPositionAndRotation(
                new Vector3(block.Middle.x, (block.Bottom + block.Top) / 2f, block.Middle.y), Quaternion.LookRotation(new Vector3(block.Ahead.x, 0f, block.Ahead.y)));
            box.size = new Vector3(2f * block.HalfWidth, block.Top - block.Bottom, 2f * block.HalfLength);
        }

        static Vector2 OnMap(Vector3 position) => new Vector2(position.x, position.z);
    }
}
