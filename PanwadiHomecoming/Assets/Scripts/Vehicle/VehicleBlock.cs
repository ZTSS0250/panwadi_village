using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// The upright box around a vehicle that nothing gets into: as long and as wide as the vehicle, and at least as high as a person.
    /// Keep in step with Mover in src/solids.js of the phone preview.
    /// </summary>
    public readonly struct VehicleBlock
    {
        // Metres. Nobody looks or jumps over a motorcycle. Below the road, because at the ends of a long vehicle it may be lower.
        const float LeastHeight = 1.7f, BelowRoad = 0.5f;

        /// <summary>The middle of the box on the map, and where its front is: x is east, y is north.</summary>
        public readonly Vector2 Middle, Ahead;
        public readonly float HalfWidth, HalfLength;
        /// <summary>Heights of its lower and upper side.</summary>
        public readonly float Bottom, Top;

        /// <param name="isPulled">For a trolley behind a tractor. Its box reaches up to the hook, because whoever got between the two would be dragged along.</param>
        public VehicleBlock(VehicleBody body, bool isPulled)
        {
            VehicleModel.Shape shape = body.Model.shape;
            float front = isPulled ? shape.pull : shape.front;
            Ahead = new Vector2(Mathf.Sin(body.Heading), Mathf.Cos(body.Heading));
            Middle = body.Spot + Ahead * ((front - shape.back) / 2f - shape.middle);
            HalfWidth = shape.width / 2f;
            HalfLength = (front + shape.back) / 2f;
            Bottom = body.Position.y - BelowRoad;
            Top = body.Position.y + Mathf.Max(LeastHeight, body.Model.size.y);
        }

        /// <summary>Metres from a place on the map to the outline, negative inside. "Way" is the direction of the shortest way out.</summary>
        public float Probe(Vector2 spot, out Vector2 way)
        {
            Vector2 from = spot - Middle, right = new Vector2(Ahead.y, -Ahead.x);
            float along = Vector2.Dot(from, Ahead), side = Vector2.Dot(from, right), outAlong = Mathf.Abs(along) - HalfLength, outSide = Mathf.Abs(side) - HalfWidth;
            Vector2 towardsEnd = Ahead * Mathf.Sign(along), towardsSide = right * Mathf.Sign(side);
            if (outAlong > 0f && outSide > 0f)
            {
                Vector2 fromCorner = towardsEnd * outAlong + towardsSide * outSide;
                way = fromCorner.normalized;
                return fromCorner.magnitude;
            }

            way = outAlong > outSide ? towardsEnd : towardsSide;
            return Mathf.Max(outAlong, outSide);
        }
    }
}
