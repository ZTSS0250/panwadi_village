using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// Draws all vehicles with their riders and lamps. It comes after the camera has moved, or vehicles would appear late at the edge of the view,
    /// and before the PeopleManager draws the riders. Keep in step with src/vehicles.js of the phone preview.
    /// </summary>
    [DefaultExecutionOrder(50)]
    public sealed class VehicleRenderer : MonoBehaviour
    {
        // Metres from the camera up to which a vehicle has all its triangles.
        const float DetailDistance = 38f;
        // Outside of the view only those are drawn that are this close, because their shadows can be seen.
        const float ShadowDistance = 34f;

        // What the paint mirrors: DayCycle gives these colours to the sky, and the direction to the sun.
        static readonly int[] SkyValues = { Shader.PropertyToID("_Haze"), Shader.PropertyToID("_High"), Shader.PropertyToID("_Glow"), Shader.PropertyToID("_SunAt") };
        static readonly int Cover = Shader.PropertyToID("_Cover");

        [SerializeField] VehicleManager vehicles;
        [SerializeField] PeopleManager people;
        [SerializeField] DayCycle day;
        [SerializeField] WeatherController weather;
        [SerializeField] Camera viewer;
        [Tooltip("The picture of each model, in the same order as the models of the VehicleManager.")]
        [SerializeField] Texture2D[] pictures;

        [Header("All with GPU instancing switched on")]
        [Tooltip("Uses the shader \"Panwadi/Vehicle\".")]
        [SerializeField] Material paintMaterial;
        [Tooltip("Uses the shader \"Panwadi/Vehicle Shadow\".")]
        [SerializeField] Material shadowMaterial;
        [Tooltip("Uses the shader \"Panwadi/Headlight Beam\".")]
        [SerializeField] Material beamMaterial;
        [Tooltip("Uses the shader \"Panwadi/Vehicle Lamp\".")]
        [SerializeField] Material lampMaterial;

        readonly Dictionary<VehicleModel, VehicleFleet> fleets = new Dictionary<VehicleModel, VehicleFleet>();
        // The six sides of what the camera sees.
        readonly Plane[] view = new Plane[6];
        VehicleLights lights;
        Vector3 eye;

        /// <summary>Called by the scene builder with the pictures of all models.</summary>
        public void SetUp(Texture2D[] pictures) => this.pictures = pictures;

        void Start()
        {
            // A copy, or playing in the editor would change the material of the project.
            paintMaterial = new Material(paintMaterial);
            VehicleShape[] shapes = vehicles.Shapes;
            for (int i = 0; i < shapes.Length; i++) fleets.Add(shapes[i].Model, new VehicleFleet(shapes[i], pictures[i], paintMaterial));
            lights = new VehicleLights(shadowMaterial, beamMaterial, lampMaterial);
        }

        void OnDestroy() => Destroy(paintMaterial);

        // Also while the game is paused, or they would vanish.
        void LateUpdate()
        {
            Material sky = RenderSettings.skybox;
            foreach (int value in SkyValues) paintMaterial.SetVector(value, sky.GetVector(value));
            paintMaterial.SetFloat(Cover, sky.GetFloat(Cover));

            eye = viewer.transform.position;
            GeometryUtility.CalculateFrustumPlanes(viewer, view);
            lights.Begin(eye, day.Darkness, weather.Rain);
            foreach (Vehicle vehicle in vehicles.Traffic.Vehicles) ShowMoving(vehicle);
            // Every other trolley is loaded.
            for (int i = 0; i < vehicles.Parked.Length; i++) Show(vehicles.Parked[i], i % 2 == 1, true, out _, out _);

            lights.Draw();
            foreach (VehicleFleet fleet in fleets.Values) fleet.Draw();
        }

        /// <summary>A vehicle under way with its riders, its lamps and what it pulls.</summary>
        void ShowMoving(Vehicle vehicle)
        {
            if (vehicle.Trolley != null) Show(vehicle.Trolley, vehicle.IsTrolleyLoaded, false, out _, out _);
            if (!Show(vehicle, false, false, out Matrix4x4 place, out float away)) return;

            VehicleFleet fleet = fleets[vehicle.Model];
            lights.AddLamps(place, fleet.Shape, vehicle, away);
            if (fleet.Crews == null) return;

            Rider[] crew = fleet.Crews[vehicle.Colour % fleet.Crews.Length];
            for (int i = 0; i < crew.Length; i++)
            {
                people.Add(crew[i].Figure, place * Matrix4x4.Translate(crew[i].Shift), crew[i].Posture, 0f, vehicle.Colour * 3 + i * 5 + 1, vehicle.Colour + i * 3);
            }
        }

        /// <summary>Returns false if nobody would see it.</summary>
        /// <param name="place">Where it stands and how it is turned.</param>
        /// <param name="away">Metres from the camera.</param>
        bool Show(VehicleBody body, bool isLoaded, bool isParked, out Matrix4x4 place, out float away)
        {
            VehicleFleet fleet = fleets[body.Model];
            place = default;
            away = Vector3.Distance(body.Position, eye);
            if (away > fleet.Farthest || away > ShadowDistance && !IsInView(body.Position + Vector3.up, fleet.Reach)) return false;

            // In Unity positive angles lower the front and the left side.
            Vector3 turn = new Vector3(-body.Pitch, body.Heading, -body.Roll - body.Lean) * Mathf.Rad2Deg;
            place = Matrix4x4.TRS(body.Position, Quaternion.Euler(turn), Vector3.one);
            fleet.Add(place, body, away < DetailDistance, isLoaded, isParked);
            lights.AddShadow(place, body.Model.size, away);
            return true;
        }

        bool IsInView(Vector3 middle, float radius)
        {
            foreach (Plane side in view)
            {
                if (side.GetDistanceToPoint(middle) < -radius) return false;
            }

            return true;
        }
    }
}
