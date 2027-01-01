using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// Light and shade around the vehicles: a soft dark spot below each of them, the light of the headlights on the road, and lamps that glow.
    /// </summary>
    public sealed class VehicleLights
    {
        // So many can be shown at the same time.
        const int MostShadows = 60, MostBeams = 24, MostLamps = 200;
        // Darkness at which drivers switch the lights on, from 0 by day to 1 at night.
        const float LampsFrom = 0.25f;
        // By day they do it when it rains harder than this, and the lamps look so bright.
        const float HeavyRain = 0.5f, LampsInRain = 0.5f;
        // Metres from the camera beyond which nobody misses them. The first two fade before that, over so many metres.
        const float ShadowReach = 90f, BeamReach = 170f, LampReach = 425f, FadeOver = 20f;
        // The dark spot is larger than the vehicle by so much, and floats so many metres above the road.
        const float ShadowWidth = 1.12f, ShadowLength = 1.06f, ShadowHeight = 0.03f;
        // Metres. The strip of road that is lit, for cars and for two-wheelers, how high it floats, and where it begins as a share of the length of the vehicle.
        const float BeamWidth = 5.6f, BeamLength = 17f, NarrowBeamWidth = 3.6f, NarrowBeamLength = 11f, BeamHeight = 0.06f, BeamFrom = 0.45f;
        // Metres per second squared.
        const float Braking = -0.7f;
        // How bright the tail lights are when the lights are on, and when somebody brakes.
        const float TailStrength = 0.4f, BrakeStrength = 0.8f;
        // Lamps are seen only from the side to which they shine. The second number is how quickly they get brighter towards the front.
        const float LeastFacing = 0.05f, FacingGain = 1.6f;

        // Colours as they look on the screen, and as fourth number the width of the glow in metres.
        static readonly Vector4 Headlight = new Vector4(1f, 0.92f, 0.74f, 1.3f);
        static readonly Vector4 TailLight = new Vector4(1f, 0.09f, 0.05f, 0.75f);
        static readonly int StrengthId = Shader.PropertyToID("_Strength");
        static readonly int GlowId = Shader.PropertyToID("_Glow");

        readonly MeshCopies shadows, beams, lamps;
        Vector3 eye;
        float beamStrength;
        // 0 while they are switched off.
        float lampStrength;

        /// <param name="shadow">Uses the shader "Panwadi/Vehicle Shadow".</param>
        /// <param name="beam">Uses the shader "Panwadi/Headlight Beam".</param>
        /// <param name="lamp">Uses the shader "Panwadi/Vehicle Lamp".</param>
        public VehicleLights(Material shadow, Material beam, Material lamp)
        {
            // From -1 to 1. The beam begins at the vehicle.
            Mesh lying = Square("Vehicle_shadow", new Vector3(-1f, 0f, -1f), Vector3.forward * 2f, Vector3.right * 2f), ahead = Square("Vehicle_beam", Vector3.left, Vector3.forward, Vector3.right * 2f);
            Mesh upright = Square("Vehicle_lamp", new Vector3(-1f, -1f, 0f), Vector3.up * 2f, Vector3.right * 2f);
            shadows = new MeshCopies(lying, MostShadows, StrengthId, new RenderParams(shadow));
            beams = new MeshCopies(ahead, MostBeams, StrengthId, new RenderParams(beam));
            lamps = new MeshCopies(upright, MostLamps, GlowId, new RenderParams(lamp));
        }

        /// <summary>Call it first in every frame.</summary>
        /// <param name="eye">Where the camera is.</param>
        /// <param name="darkness">0 by day, 1 at night.</param>
        /// <param name="rain">How hard it rains, 0 to 1.</param>
        public void Begin(Vector3 eye, float darkness, float rain)
        {
            this.eye = eye;
            lampStrength = darkness > LampsFrom ? 1f : rain > HeavyRain ? LampsInRain : 0f;
            beamStrength = Mathf.Clamp01((darkness - LampsFrom) * 2f);
        }

        /// <summary>The spot below a vehicle. It makes it stand on the ground in every weather.</summary>
        /// <param name="size">Width, height and length of the vehicle.</param>
        /// <param name="away">Metres from the camera.</param>
        public void AddShadow(in Matrix4x4 place, Vector3 size, float away)
        {
            if (away >= ShadowReach) return;

            var stretch = new Vector3(size.x * ShadowWidth / 2f, 1f, size.z * ShadowLength / 2f);
            shadows.Add(place * Matrix4x4.TRS(Vector3.up * ShadowHeight, Quaternion.identity, stretch), Vector4.one * Mathf.Min(1f, (ShadowReach - away) / FadeOver));
        }

        /// <summary>The lamps of a vehicle under way, and what they light up.</summary>
        /// <param name="away">Metres from the camera.</param>
        public void AddLamps(in Matrix4x4 place, VehicleShape shape, Vehicle vehicle, float away)
        {
            bool isBraking = vehicle.Acceleration < Braking || vehicle.Standing > 0f;
            if (away >= LampReach || lampStrength == 0f && !isBraking) return;

            Vector3 ahead = place.GetColumn(2);
            float facing = Vector3.Dot(ahead, (eye - place.GetPosition()).normalized);
            if (facing > LeastFacing) AddGlow(place, shape.Lamps, Headlight, Mathf.Min(1f, facing * FacingGain) * lampStrength);
            else if (facing < -LeastFacing) AddGlow(place, shape.Tails, TailLight, Mathf.Min(1f, -facing * FacingGain) * Mathf.Max(lampStrength * TailStrength, isBraking ? BrakeStrength : 0f));

            if (beamStrength == 0f || away >= BeamReach) return;

            bool isNarrow = shape.Model.IsTwoWheeler;
            var stretch = new Vector3((isNarrow ? NarrowBeamWidth : BeamWidth) / 2f, 1f, isNarrow ? NarrowBeamLength : BeamLength);
            beams.Add(place * Matrix4x4.TRS(new Vector3(0f, BeamHeight, shape.Model.size.z * BeamFrom), Quaternion.identity, stretch), Vector4.one * (beamStrength * Mathf.Min(1f, (BeamReach - away) / FadeOver)));
        }

        /// <summary>Draws all that was added, and forgets it.</summary>
        public void Draw()
        {
            shadows.Draw();
            beams.Draw();
            lamps.Draw();
        }

        void AddGlow(in Matrix4x4 place, Vector3[] spots, Vector4 look, float strength)
        {
            if (strength == 0f) return;

            var numbers = new Vector4(look.x * strength, look.y * strength, look.z * strength, look.w);
            foreach (Vector3 spot in spots) lamps.Add(Matrix4x4.Translate(place.MultiplyPoint3x4(spot)), numbers);
        }

        /// <summary>Two triangles that can be seen from where "up" is up and "right" is to the right.</summary>
        static Mesh Square(string name, Vector3 corner, Vector3 up, Vector3 right)
        {
            var mesh = new Mesh { name = name, vertices = new[] { corner, corner + up, corner + up + right, corner + right }, triangles = new[] { 0, 1, 2, 0, 2, 3 } };
            mesh.UploadMeshData(true);
            return mesh;
        }
    }
}
