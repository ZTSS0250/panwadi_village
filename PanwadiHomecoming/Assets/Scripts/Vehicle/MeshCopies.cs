using UnityEngine;

namespace Panwadi
{
    /// <summary>Copies of one mesh that are drawn in one go. Each has a place, and four numbers for the shader, for example its paint.</summary>
    public sealed class MeshCopies
    {
        readonly Mesh mesh;
        readonly int numbersId;
        readonly RenderParams parameters;
        readonly Matrix4x4[] places;
        readonly Vector4[] numbers;
        int count;

        /// <param name="most">There is room for so many. Whatever comes after that is left out.</param>
        /// <param name="numbersId">The property of the shader that gets the four numbers.</param>
        /// <param name="parameters">Its property block is kept, so that it can hold a picture for example.</param>
        public MeshCopies(Mesh mesh, int most, int numbersId, RenderParams parameters)
        {
            this.mesh = mesh;
            this.numbersId = numbersId;
            parameters.matProps ??= new MaterialPropertyBlock();
            this.parameters = parameters;
            places = new Matrix4x4[most];
            numbers = new Vector4[most];
        }

        public void Add(in Matrix4x4 place, Vector4 itsNumbers)
        {
            if (count == places.Length) return;

            places[count] = place;
            numbers[count++] = itsNumbers;
        }

        /// <summary>Draws all that were added, and forgets them.</summary>
        public void Draw()
        {
            if (count == 0) return;

            parameters.matProps.SetVectorArray(numbersId, numbers);
            Graphics.RenderMeshInstanced(parameters, mesh, 0, places, count);
            count = 0;
        }
    }
}
