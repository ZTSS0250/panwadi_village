using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// Drops that fall around the camera, and small splashes where they land. Each drop lives just as long as it takes to the roof or the ground below it,
    /// so none falls through a roof. The two particle systems only draw and move what this class sends out.
    /// Keep in step with src/rain.js of the phone preview.
    /// </summary>
    public sealed class Rain : MonoBehaviour
    {
        /// <summary>So many drops are in the air when it rains hardest.</summary>
        public const int MostDrops = 700;
        /// <summary>After a quick turn there are twice as many for a moment, because those behind the camera still have to land.</summary>
        public const int MostAfterTurn = 2 * MostDrops;
        public const int MostSplashes = 110;
        public const float SplashSeconds = 0.28f;

        // Metres. The drops cover a square in front of the camera, this far to each side of its middle.
        const float Reach = 5.5f, Ahead = 3.5f;
        const float StartHeight = 4f;
        // Drops that would fall further than this go out in the air.
        const float LongestFall = 15f;
        const float Speed = 9f;
        // They need about 0.7 seconds to the ground.
        const float DropsPerSecond = MostDrops / 0.7f;
        // Not every drop splashes, or there would be more rings than drops to see.
        const float SplashShare = 0.19f;
        const float AboveGround = 0.015f;
        // Rings lie flat, so they would stick out of a sloping roof.
        const float FlatEnough = 0.95f;

        // The wind carries them a little. x is east, z is north.
        static readonly Vector3 Falling = new Vector3(0.13f, -1f, -0.06f);

        [SerializeField] WeatherController weather;
        [Tooltip("The camera.")]
        [SerializeField] Transform viewer;
        [SerializeField] ParticleSystem drops;
        [SerializeField] ParticleSystem splashes;

        // The middle of the square in the last frame.
        Vector3 lastMiddle;
        // Drops that should have started by now, and drops that are missing where the square has not been before.
        float owed;
        float missing;

        // Not in LateUpdate: by then Unity is already moving the particles, and would have to wait for that.
        void Update()
        {
            Vector3 middle = viewer.position + Quaternion.Euler(0f, viewer.eulerAngles.y, 0f) * (Vector3.forward * Ahead), way = middle - lastMiddle;
            lastMiddle = middle;
            float strength = weather.Rain;
            if (strength == 0f) return;

            owed += strength * DropsPerSecond * Time.deltaTime;
            for (; owed >= 1f; owed--)
            {
                // Spread over the way that they fall in one frame, or they would come down in layers.
                float height = StartHeight + Speed * Time.deltaTime * Random.value;
                LetFall(middle + new Vector3(Random.Range(-Reach, Reach), height, Random.Range(-Reach, Reach)), 0f, strength);
            }

            FillNewPart(middle, way, strength);
        }

        /// <summary>
        /// When the camera turns, the square moves to land where it has not rained yet. That is a strip in the east or west, and another one in the north or south.
        /// Drops have to be there at every height at once. From above they would need a while to come down.
        /// </summary>
        void FillNewPart(Vector3 middle, Vector3 way, float strength)
        {
            const float side = 2f * Reach;
            float width = Mathf.Min(Mathf.Abs(way.x), side), depth = Mathf.Min(Mathf.Abs(way.z), side);
            float first = width * side, second = (side - width) * depth;
            // As many as start there while one drop falls as far as it can. Most of them have landed by now.
            missing += strength * DropsPerSecond * (LongestFall / Speed) * (first + second) / (side * side);
            for (; missing >= 1f; missing--)
            {
                bool isInFirst = Random.value * (first + second) < first;
                float x = isInFirst ? Reach - Random.value * width : Random.value * (side - width) - Reach;
                float z = isInFirst ? Random.Range(-Reach, Reach) : Reach - Random.value * depth;
                LetFall(middle + new Vector3(Mathf.Sign(way.x) * x, StartHeight, Mathf.Sign(way.z) * z), LongestFall * Random.value, strength);
            }
        }

        /// <param name="fallen">Metres that it has fallen from its start already.</param>
        void LetFall(Vector3 start, float fallen, float strength)
        {
            Vector3 velocity = Falling * (Speed * Random.Range(0.85f, 1.15f));
            bool lands = Physics.Raycast(start, velocity, out RaycastHit ground, LongestFall, VehicleManager.AllButVehicles, QueryTriggerInteraction.Ignore);
            float left = (lands ? ground.distance : LongestFall) - fallen, speed = velocity.magnitude;
            if (left <= 0f) return;

            var drop = new ParticleSystem.EmitParams
            {
                position = start + velocity * (fallen / speed),
                velocity = velocity,
                startLifetime = left / speed,
                startColor = SeeThrough(0.25f + 0.3f * strength)
            };
            drops.Emit(drop, 1);

            // The splash does not wait for the drop: among so many nobody can tell.
            if (fallen > 0f || !lands || ground.normal.y < FlatEnough || Random.value > SplashShare) return;

            var splash = new ParticleSystem.EmitParams { position = ground.point + Vector3.up * AboveGround, startColor = SeeThrough(0.75f * strength) };
            splashes.Emit(splash, 1);
        }

        /// <summary>The shader takes the colour itself from the haze.</summary>
        static Color SeeThrough(float opacity) => new Color(1f, 1f, 1f, opacity);
    }
}
