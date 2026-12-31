using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// Trees with a crown radius of 1 m and a height of 1 m, to be stretched to the measured size of each tree.
    /// The data does not name the species, so the shape only follows from the proportions. Uses foliage.png, see make-textures.mjs.
    /// </summary>
    public static class TreeMesh
    {
        public sealed class Shape
        {
            public string Name;
            /// <summary>Typical height for a crown radius of 1. Leaves keep their proportions at this height.</summary>
            public float Height;
            /// <summary>Lowest leaves, as a share of the height.</summary>
            public float CrownBottom;
            public int LeafCards;
            /// <summary>The whole tree in foliage.png. Stays clear of the bark next to it, which would show as a line beside far trees.</summary>
            public Rect Picture;
        }

        /// <summary>For a crown radius of 1 m.</summary>
        public const float TrunkRadius = 0.06f;

        public static readonly Shape Tall = new Shape { Name = "Tall", Height = 2.1f, CrownBottom = 0.3f, LeafCards = 38, Picture = new Rect(0.02f, 0f, 0.46f, 0.5f) };
        public static readonly Shape Broad = new Shape { Name = "Broad", Height = 1.4f, CrownBottom = 0.33f, LeafCards = 40, Picture = new Rect(0.5f, 0.5f, 0.5f, 0.5f) };
        public static readonly Shape Bush = new Shape { Name = "Bush", Height = 1.05f, CrownBottom = 0.04f, LeafCards = 24, Picture = new Rect(0.5f, 0.25f, 0.25f, 0.25f) };
        public static readonly Shape[] Shapes = { Tall, Broad, Bush };

        const int TrunkSides = 6;
        const float LeafCardSize = 0.46f;
        static readonly Rect Leaves = new Rect(0.003f, 0.503f, 0.494f, 0.494f);
        // The middle of the leaf picture has no holes.
        static readonly Rect DenseLeaves = new Rect(0.17f, 0.67f, 0.16f, 0.16f);
        static readonly Rect Bark = new Rect(0.51f, 0.01f, 0.48f, 0.23f);

        public static Shape ShapeFor(float height, float crownRadius)
        {
            if (height < 4.2f) return Bush;
            return height > crownRadius * 1.75f ? Tall : Broad;
        }

        /// <summary>Trunk, branches and leaves for trees close to the player.</summary>
        public static void AppendNear(MeshBuffer mesh, Shape shape)
        {
            float bottom = shape.Height * shape.CrownBottom, middle = (shape.Height + bottom) * 0.5f, half = (shape.Height - bottom) * 0.5f;
            int first = mesh.Vertices.Count;
            AppendLimb(mesh, new Vector3(0f, -0.12f, 0f), new Vector3(0.04f, middle, 0.02f), TrunkRadius, TrunkRadius * 0.55f, TrunkSides);
            for (int i = 0; i < 4 && shape != Bush; i++)
            {
                float angle = i * 1.7f + 0.4f, reach = 0.52f + 0.08f * (i % 3);
                AppendLimb(mesh, new Vector3(0.015f, bottom * (0.72f + 0.12f * i), 0.01f), new Vector3(Mathf.Sin(angle) * reach, middle + half * 0.15f * (i % 2), Mathf.Cos(angle) * reach), TrunkRadius * 0.5f, TrunkRadius * 0.2f, 3);
            }

            AppendCore(mesh, new Vector3(0f, middle, 0f), new Vector3(0.6f, half * 0.62f, 0.6f));
            // Evenly spread directions, but none straight down.
            var random = new System.Random(465001);
            for (int i = 0; i < shape.LeafCards; i++)
            {
                float up = 1f - 1.72f * (i + 0.5f) / shape.LeafCards, around = i * 2.39996f, flat = Mathf.Sqrt(1f - up * up);
                var outward = new Vector3(Mathf.Sin(around) * flat, up, Mathf.Cos(around) * flat);
                float depth = 0.6f + 0.14f * (float)random.NextDouble();
                var centre = new Vector3(outward.x * depth, middle + outward.y * half * (depth + 0.06f), outward.z * depth);
                AppendLeafCard(mesh, centre, outward, random);
            }

            ScaleToUnitHeight(mesh, first, shape.Height);
        }

        /// <summary>Two crossed pictures of the whole tree, for trees further away.</summary>
        public static void AppendFar(MeshBuffer mesh, Shape shape)
        {
            foreach (float angle in new[] { 0.4f, 0.4f + Mathf.PI * 0.5f })
            {
                var side = new Vector3(Mathf.Sin(angle), 0f, Mathf.Cos(angle)) * (1.04f * shape.Picture.width / shape.Picture.height);
                int first = mesh.Vertices.Count;
                mesh.AddQuad(-side, -side + Vector3.up, side + Vector3.up, side, shape.Picture);
                // Lit from above like open ground, whichever way the picture faces.
                for (int i = first; i < mesh.Normals.Count; i++) mesh.Normals[i] = Vector3.up;
            }
        }

        /// <summary>A single branch that leans out of a pot.</summary>
        public static void AppendTwig(MeshBuffer mesh, Vector3 foot, float turn, float size)
        {
            float angle = turn * Mathf.Deg2Rad;
            var outward = new Vector3(Mathf.Sin(angle), 0f, Mathf.Cos(angle));
            Vector3 right = new Vector3(outward.z, 0f, -outward.x) * (size * 0.5f), up = (Vector3.up + outward * 0.35f).normalized * size;
            mesh.AddQuad(foot - right, foot - right + up, foot + right + up, foot + right, Leaves);
            for (int i = mesh.Normals.Count - 4; i < mesh.Normals.Count; i++) mesh.Normals[i] = (outward * 0.5f + Vector3.up).normalized;
        }

        /// <summary>A tapering prism of bark.</summary>
        static void AppendLimb(MeshBuffer mesh, Vector3 from, Vector3 to, float startRadius, float endRadius, int sides)
        {
            Vector3 along = (to - from).normalized;
            Vector3 across = Vector3.Cross(along, Mathf.Abs(along.y) > 0.9f ? Vector3.right : Vector3.up).normalized, other = Vector3.Cross(along, across);
            for (int i = 0; i < sides; i++)
            {
                Vector3 a = Around(i), b = Around(i + 1);
                mesh.AddQuad(from + a * startRadius, to + a * endRadius, to + b * endRadius, from + b * startRadius, new Rect(Bark.x + Bark.width * i / sides, Bark.y, Bark.width / sides, Bark.height));
            }

            Vector3 Around(int step)
            {
                float angle = step * 2f * Mathf.PI / sides;
                return across * Mathf.Cos(angle) + other * Mathf.Sin(angle);
            }
        }

        /// <summary>A dark lump inside the crown, so that nobody can look through the tree.</summary>
        static void AppendCore(MeshBuffer mesh, Vector3 centre, Vector3 radius)
        {
            const int sides = 7;
            int top = Corner(Vector3.up, 0f), bottom = Corner(Vector3.down, 0f), upper = mesh.Vertices.Count;
            for (int i = 0; i < sides; i++) Corner(OnRing(i, 0.55f), 0.5f);
            int lower = mesh.Vertices.Count;
            for (int i = 0; i < sides; i++) Corner(OnRing(i + 0.5f, -0.55f), 1f);
            for (int i = 0; i < sides; i++)
            {
                int next = (i + 1) % sides;
                mesh.AddTriangle(top, upper + i, upper + next);
                mesh.AddTriangle(upper + i, lower + i, upper + next);
                mesh.AddTriangle(upper + next, lower + i, lower + next);
                mesh.AddTriangle(bottom, lower + next, lower + i);
            }

            Vector3 OnRing(float step, float up)
            {
                float angle = step * 2f * Mathf.PI / sides, flat = Mathf.Sqrt(1f - up * up);
                return new Vector3(Mathf.Sin(angle) * flat, up, Mathf.Cos(angle) * flat);
            }

            int Corner(Vector3 direction, float v) => mesh.AddVertex(
                centre + new Vector3(direction.x * radius.x, direction.y * radius.y, direction.z * radius.z), direction,
                new Vector2(DenseLeaves.x + DenseLeaves.width * (0.5f + 0.5f * direction.x), DenseLeaves.y + DenseLeaves.height * v));
        }

        /// <summary>A picture of a branch, seen from both sides. Lit as if it were part of a round crown.</summary>
        static void AppendLeafCard(MeshBuffer mesh, Vector3 centre, Vector3 outward, System.Random random)
        {
            Vector3 tilt = new Vector3(Spread(), Spread() + 0.25f, Spread()) * 0.75f;
            Vector3 facing = (outward + tilt).normalized;
            Vector3 across = Vector3.Cross(facing, Mathf.Abs(facing.y) > 0.9f ? Vector3.right : Vector3.up).normalized, up = Vector3.Cross(across, facing);
            float turn = 2f * Mathf.PI * (float)random.NextDouble(), size = LeafCardSize * (0.85f + 0.35f * (float)random.NextDouble());
            Vector3 right = (across * Mathf.Cos(turn) + up * Mathf.Sin(turn)) * size, top = (up * Mathf.Cos(turn) - across * Mathf.Sin(turn)) * size;

            int first = mesh.Vertices.Count;
            mesh.AddQuad(centre - right - top, centre - right + top, centre + right + top, centre + right - top, Leaves);
            for (int i = first; i < mesh.Normals.Count; i++) mesh.Normals[i] = (outward + (mesh.Vertices[i] - centre) * 0.6f + Vector3.up * 0.25f).normalized;

            float Spread() => (float)random.NextDouble() - 0.5f;
        }

        static void ScaleToUnitHeight(MeshBuffer mesh, int first, float height)
        {
            for (int i = first; i < mesh.Vertices.Count; i++) mesh.Vertices[i] = new Vector3(mesh.Vertices[i].x, mesh.Vertices[i].y / height, mesh.Vertices[i].z);
        }
    }
}
