using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi
{
    /// <summary>Everybody who has the same figure. They are drawn in two goes: those nearby with all their triangles, and those in the distance with few.</summary>
    public sealed class Crowd
    {
        // So many people of one figure can be shown at the same time.
        const int MostNear = 16, MostFar = 48;

        static readonly int PictureId = Shader.PropertyToID("_Picture");
        static readonly int PosturesId = Shader.PropertyToID("_Postures");
        static readonly int MomentId = Shader.PropertyToID("_Moment");
        static readonly int FirstId = Shader.PropertyToID("_First");
        static readonly int SecondId = Shader.PropertyToID("_Second");

        readonly FigureShape shape;
        readonly Group near, far;

        public Crowd(FigureShape shape, Texture picture)
        {
            this.shape = shape;
            near = new Group(shape.Detailed, MostNear, shape.Postures, picture);
            far = new Group(shape.Simple, MostFar, shape.Postures, picture);
        }

        public void Add(bool isNear, in Matrix4x4 place, string movementName, float seconds, int firstGarment, int secondGarment)
        {
            if (!shape.Movements.TryGetValue(movementName, out FigureShape.Movement movement))
            {
                throw new InvalidOperationException($"The figure \"{shape.Name}\" has no movement called \"{movementName}\".");
            }

            // When too many are nearby, the simple body has to do for the rest of them.
            Group group = isNear && !near.IsFull ? near : far;
            if (group.IsFull) return;

            group.Add(place, movement.MomentAt(seconds), shape.FirstColours[firstGarment % shape.FirstColours.Length], shape.SecondColours[secondGarment % shape.SecondColours.Length]);
        }

        /// <summary>Draws everybody who was added, and forgets them.</summary>
        public void Draw(Material material)
        {
            near.Draw(material);
            far.Draw(material);
        }

        /// <summary>People who are drawn with the same mesh, in one go.</summary>
        sealed class Group
        {
            readonly Mesh mesh;
            readonly MaterialPropertyBlock properties = new MaterialPropertyBlock();
            readonly Matrix4x4[] places;
            readonly Vector4[] moments, firstColours, secondColours;
            int count;

            public Group(Mesh mesh, int most, Texture postures, Texture picture)
            {
                this.mesh = mesh;
                places = new Matrix4x4[most];
                moments = new Vector4[most];
                firstColours = new Vector4[most];
                secondColours = new Vector4[most];
                properties.SetTexture(PosturesId, postures);
                properties.SetTexture(PictureId, picture);
            }

            public bool IsFull => count == places.Length;

            public void Add(in Matrix4x4 place, Vector4 moment, Vector4 firstColour, Vector4 secondColour)
            {
                places[count] = place;
                moments[count] = moment;
                firstColours[count] = firstColour;
                secondColours[count++] = secondColour;
            }

            public void Draw(Material material)
            {
                if (count == 0) return;

                properties.SetVectorArray(MomentId, moments);
                properties.SetVectorArray(FirstId, firstColours);
                properties.SetVectorArray(SecondId, secondColours);
                var parameters = new RenderParams(material) { matProps = properties, shadowCastingMode = ShadowCastingMode.On, receiveShadows = true };
                Graphics.RenderMeshInstanced(parameters, mesh, 0, places, count);
                count = 0;
            }
        }
    }
}
