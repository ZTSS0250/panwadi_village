using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Collects triangles before they become a Mesh. Makes no engine calls, so it can be tested outside Unity.</summary>
    public sealed class MeshBuffer
    {
        // As drawn in concrete.png.
        const float BoxTexture = 3f;

        public readonly List<Vector3> Vertices = new List<Vector3>();
        public readonly List<Vector3> Normals = new List<Vector3>();
        public readonly List<Vector2> Uvs = new List<Vector2>();
        public readonly List<int> Triangles = new List<int>();

        public bool IsEmpty => Triangles.Count == 0;

        public int AddVertex(Vector3 position, Vector3 normal, Vector2 uv)
        {
            Vertices.Add(position);
            Normals.Add(normal);
            Uvs.Add(uv);
            return Vertices.Count - 1;
        }

        /// <summary>Lifts all vertices that were added since there were "first" of them.</summary>
        public void Raise(int first, float height)
        {
            for (int i = first; i < Vertices.Count; i++) Vertices[i] += Vector3.up * height;
        }

        /// <summary>Corners in clockwise order as seen from the visible side.</summary>
        public void AddTriangle(int a, int b, int c)
        {
            Triangles.Add(a);
            Triangles.Add(b);
            Triangles.Add(c);
        }

        /// <summary>Flat rectangle. Corners are named as seen from the visible side.</summary>
        public void AddQuad(Vector3 bottomLeft, Vector3 topLeft, Vector3 topRight, Vector3 bottomRight, Rect uv)
        {
            Vector3 normal = Vector3.Cross(topLeft - bottomLeft, bottomRight - bottomLeft).normalized;
            int a = AddVertex(bottomLeft, normal, new Vector2(uv.xMin, uv.yMin));
            int b = AddVertex(topLeft, normal, new Vector2(uv.xMin, uv.yMax));
            int c = AddVertex(topRight, normal, new Vector2(uv.xMax, uv.yMax));
            int d = AddVertex(bottomRight, normal, new Vector2(uv.xMax, uv.yMin));
            AddTriangle(a, b, c);
            AddTriangle(a, c, d);
        }

        /// <summary>Box given by its centre and the vectors from there to its right, top and front faces. The texture repeats every 3 m.</summary>
        public void AddBox(Vector3 centre, Vector3 right, Vector3 up, Vector3 forward)
        {
            Side(forward, -right, up);
            Side(-forward, right, up);
            Side(right, forward, up);
            Side(-right, -forward, up);
            Side(up, right, forward);
            Side(-up, right, -forward);

            // sideRight and sideUp are the directions seen when looking at that face from outside.
            void Side(Vector3 outward, Vector3 sideRight, Vector3 sideUp) => AddQuad(
                centre + outward - sideRight - sideUp, centre + outward - sideRight + sideUp,
                centre + outward + sideRight + sideUp, centre + outward + sideRight - sideUp, new Rect(0f, 0f, sideRight.magnitude * 2f / BoxTexture, sideUp.magnitude * 2f / BoxTexture));
        }
    }
}
