using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi
{
    /// <summary>All vehicles of one model. Each of its parts is drawn in one go for all of them that are nearby, and in another for those in the distance.</summary>
    public sealed class VehicleFleet
    {
        // So many vehicles of one model can be shown at the same time.
        const int MostNear = 14, MostFar = 40;
        // Nobody misses a vehicle that is further away than so many times its length, or than so many metres.
        const float FarthestTimesLength = 130f, FarthestView = 620f;
        // Metres. Wheels that are no further behind the foremost ones than this turn when it steers.
        const float SameAxle = 0.1f;

        static readonly int PictureId = Shader.PropertyToID("_Picture");
        static readonly int PaintId = Shader.PropertyToID("_Paint");

        public readonly VehicleShape Shape;
        /// <summary>Metres from the camera beyond which it is not drawn.</summary>
        public readonly float Farthest;
        /// <summary>Metres from its middle to its corners.</summary>
        public readonly float Reach;
        /// <summary>Who can sit on it. Null if nobody can be seen in it.</summary>
        public readonly Rider[][] Crews;

        // For each part of the shape.
        readonly MeshCopies[] near, far;
        // How far ahead the foremost wheels are.
        readonly float front = float.NegativeInfinity;
        int nearCount, farCount;

        /// <param name="material">Uses the shader "Panwadi/Vehicle".</param>
        public VehicleFleet(VehicleShape shape, Texture picture, Material material)
        {
            Shape = shape;
            Farthest = Mathf.Min(FarthestView, shape.Model.size.z * FarthestTimesLength);
            Reach = shape.Model.size.magnitude / 2f;
            Crews = VehicleCrews.Of(shape.Model.kind);
            near = new MeshCopies[shape.Parts.Length];
            far = new MeshCopies[shape.Parts.Length];
            for (int i = 0; i < shape.Parts.Length; i++)
            {
                VehicleShape.Part part = shape.Parts[i];
                bool isWheel = part.Kind == VehiclePart.Wheel;
                int each = isWheel ? part.Wheels.Length : 1;
                // Wheels are not worth a drawing of their own there: most of them stand in the shadow of the body anyway.
                near[i] = Copies(part.Detailed, MostNear * each, isWheel ? ShadowCastingMode.Off : ShadowCastingMode.On);
                far[i] = Copies(part.Simple, MostFar * each, ShadowCastingMode.Off);
                foreach (Vector3 wheel in part.Wheels) front = Mathf.Max(front, wheel.z);
            }

            MeshCopies Copies(Mesh mesh, int most, ShadowCastingMode shadows)
            {
                var properties = new MaterialPropertyBlock();
                properties.SetTexture(PictureId, picture);
                return new MeshCopies(mesh, most, PaintId, new RenderParams(material) { matProps = properties, shadowCastingMode = shadows, receiveShadows = true });
            }
        }

        /// <summary>Shows a vehicle in this frame.</summary>
        /// <param name="isLoaded">Whether its load can be seen, if the model has one.</param>
        /// <param name="isParked">Trolleys stand on their leg then.</param>
        public void Add(in Matrix4x4 place, VehicleBody body, bool isNear, bool isLoaded, bool isParked)
        {
            // When too many are nearby, the simple shape has to do for the rest of them.
            bool isDetailed = isNear && nearCount < MostNear;
            if (!isDetailed && farCount == MostFar) return;

            if (isDetailed) nearCount++;
            else farCount++;
            MeshCopies[] copies = isDetailed ? near : far;
            Vector4 paint = Shape.Paints[body.Colour % Shape.Paints.Length];
            for (int i = 0; i < copies.Length; i++)
            {
                VehicleShape.Part part = Shape.Parts[i];
                if (part.Kind == VehiclePart.Load && !isLoaded || part.Kind == VehiclePart.Leg && !isParked) continue;

                if (part.Kind != VehiclePart.Wheel) copies[i].Add(place, paint);
                else foreach (Vector3 middle in part.Wheels) copies[i].Add(place * Matrix4x4.TRS(middle, TurnOf(part, middle, body), Vector3.one), Vector4.one);
            }
        }

        /// <summary>Draws all that were added, and forgets them.</summary>
        public void Draw()
        {
            foreach (MeshCopies copies in near) copies.Draw();
            foreach (MeshCopies copies in far) copies.Draw();
            nearCount = farCount = 0;
        }

        /// <summary>How a wheel is turned against its vehicle. One shape has to do for both sides: on the other side it is turned round, and rolls the other way.</summary>
        Quaternion TurnOf(VehicleShape.Part part, Vector3 middle, VehicleBody body)
        {
            bool isOtherSide = middle.x * part.Wheels[0].x < 0f;
            float rolled = body.Rolled / part.Radius * Mathf.Rad2Deg % 360f, steering = middle.z > front - SameAxle ? body.Steering * Mathf.Rad2Deg : 0f;
            return Quaternion.Euler(isOtherSide ? -rolled : rolled, isOtherSide ? steering + 180f : steering, 0f);
        }
    }
}
