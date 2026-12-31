using UnityEngine;

namespace Panwadi
{
    /// <summary>One bird: where it is, how it holds itself and how it moves. BirdManager decides where it goes.</summary>
    public sealed class Bird
    {
        const float FullTurn = 2f * Mathf.PI;
        // A little larger than in life, or the small ones would be lost on a phone's screen.
        const float Size = 1.2f;

        public readonly BirdShape Shape;
        /// <summary>Never changes, so that each bird has its own way.</summary>
        public readonly float Seed = Random.Range(0f, 7f);

        public Vector3 Position;
        /// <summary>Metres per second.</summary>
        public Vector3 Velocity;
        /// <summary>Where it looks, in radians clockwise from north.</summary>
        public float Heading;
        /// <summary>How far it leans to the right, in radians.</summary>
        public float Bank;
        /// <summary>1 while the wings beat with full strength, 0 while gliding.</summary>
        public float Effort = 1f;
        public bool IsShown;
        /// <summary>Seconds until it does something else.</summary>
        public float Wait;
        /// <summary>Where it is going. In a flock its place there: to the right, up and ahead.</summary>
        public Vector3 Place;

        /// <summary>Birds on wires: the number of the perch, or -1 as long as there is none.</summary>
        public int Perch = -1;
        public bool IsSitting;
        /// <summary>How high it flies on the way to the next perch.</summary>
        public float Rise;

        /// <summary>Birds on the ground: whether it has landed.</summary>
        public bool IsDown;
        /// <summary>Seconds that are left of a hop, and where that began.</summary>
        public float Hop;
        public Vector3 HopStart;
        /// <summary>Seconds since it flew up again.</summary>
        public float Airborne;

        // Radians, up with the beak.
        float pitch;
        // Where the wings are in their beat, in radians.
        float beat = Random.Range(0f, FullTurn);
        // 0 spread out, 1 folded.
        float fold;

        public Bird(BirdShape shape) => Shape = shape;

        public Matrix4x4 Placement => Matrix4x4.TRS(Position, Quaternion.Euler(-pitch * Mathf.Rad2Deg, Heading * Mathf.Rad2Deg, -Bank * Mathf.Rad2Deg), Vector3.one * Size);

        /// <summary>What Bird.shader bends the wings by: where they are in their beat, how far they swing, and how much they are folded.</summary>
        public Vector4 Pose => new Vector4(beat, Shape.Swing * Effort, fold);

        public void Appear(Vector3 position, bool isFolded)
        {
            Position = position;
            Velocity = Vector3.zero;
            pitch = Bank = 0f;
            fold = isFolded ? 1f : 0f;
            IsShown = true;
        }

        /// <summary>Flies towards a spot. Returns the distance that was left.</summary>
        public float FlyTo(Vector3 target, float speed, float seconds, float agility)
        {
            Vector3 way = target - Position;
            float left = way.magnitude;
            Velocity = Vector3.Lerp(Velocity, way * (speed / Mathf.Max(left, 0.001f)), agility * seconds);
            Position += Velocity * seconds;
            TurnAlong(seconds);
            return left;
        }

        /// <summary>Puts it on a spot of its path and turns it the way it has moved.</summary>
        public void MoveTo(Vector3 spot, float seconds)
        {
            Velocity = (spot - Position) / seconds;
            Position = spot;
            TurnAlong(seconds);
        }

        /// <summary>Folds its wings and holds its body at this angle.</summary>
        public void Rest(float angle, float seconds)
        {
            fold = Mathf.Min(1f, fold + 5f * seconds);
            Effort = Mathf.Lerp(Effort, 0f, 6f * seconds);
            pitch = Mathf.Lerp(pitch, angle, 9f * seconds);
            Bank = Mathf.Lerp(Bank, 0f, 5f * seconds);
        }

        public void BeatWings(float seconds) => beat = Mathf.Repeat(beat + seconds * Shape.Beats * FullTurn * (0.9f + 0.03f * Seed), FullTurn);

        void TurnAlong(float seconds)
        {
            fold = Mathf.Max(0f, fold - 6f * seconds);
            float level = new Vector2(Velocity.x, Velocity.z).magnitude;
            if (level < 0.05f) return;

            float turn = Mathf.Repeat(Mathf.Atan2(Velocity.x, Velocity.z) - Heading + Mathf.PI, FullTurn) - Mathf.PI;
            Heading += turn * Mathf.Min(1f, 6f * seconds);
            Bank = Mathf.Lerp(Bank, Mathf.Clamp(turn * 1.6f, -0.9f, 0.9f), 4f * seconds);
            pitch = Mathf.Lerp(pitch, Mathf.Atan2(Velocity.y, level) * 0.6f, 5f * seconds);
        }
    }
}
