using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    /// <summary>One kind of bird: its mesh with the wings spread out, and how it flies.</summary>
    public sealed class BirdShape
    {
        public string Name;
        public Mesh Mesh;
        /// <summary>Beats of the wings each second.</summary>
        public float Beats;
        /// <summary>How far the wings swing up and down, in radians.</summary>
        public float Swing;
        /// <summary>Metres each second.</summary>
        public float Speed;
    }

    /// <summary>
    /// Builds the birds from Assets/Models/Village/birds.json. In that file a bird looks towards +z and x points to its left.
    /// In Unity x points to the right, so everything is mirrored here.
    /// </summary>
    public static class BirdShapes
    {
        /// <summary>Field names must match Tools/life/birds.mjs.</summary>
        [Serializable]
        sealed class Contents
        {
            public Model[] birds;
        }

        [Serializable]
        sealed class Model
        {
            public string name;
            public float[] points;
            public float[] normals;
            /// <summary>Red, green and blue of each corner as linear light.</summary>
            public float[] colours;
            /// <summary>Distance of each corner from the shoulder, negative on one side. 0 for everything that is not a wing.</summary>
            public float[] wings;
            public int[] triangles;
            /// <summary>Where the wings are fixed, and how far from there they bend. Metres.</summary>
            public float shoulderAcross;
            public float shoulderHeight;
            public float joint;
            public float beats;
            /// <summary>Degrees.</summary>
            public float swing;
            public float speed;
        }

        public static List<BirdShape> Load(TextAsset file)
        {
            var shapes = new List<BirdShape>();
            foreach (Model model in JsonUtility.FromJson<Contents>(file.text).birds)
            {
                shapes.Add(new BirdShape { Name = model.name, Mesh = BuildMesh(model), Beats = model.beats, Swing = model.swing * Mathf.Deg2Rad, Speed = model.speed });
            }

            return shapes;
        }

        static Mesh BuildMesh(Model model)
        {
            int count = model.wings.Length;
            Vector3[] points = new Vector3[count], normals = new Vector3[count];
            // As exact numbers: the black of a crow would be lost in the 256 steps of a Color32.
            var colours = new Color[count];
            var wings = new Vector4[count];
            float reach = 0f;
            for (int i = 0; i < count; i++)
            {
                points[i] = Mirrored(model.points, i);
                normals[i] = Mirrored(model.normals, i);
                colours[i] = new Color(model.colours[i * 3], model.colours[i * 3 + 1], model.colours[i * 3 + 2]);
                // What Bird.shader needs to bend the wings.
                wings[i] = new Vector4(-model.wings[i], model.shoulderAcross, model.shoulderHeight, model.joint);
                reach = Mathf.Max(reach, points[i].magnitude);
            }

            TurnOutwards(model.triangles, points, normals);
            var mesh = new Mesh { name = $"Bird_{model.name}" };
            mesh.SetVertices(points);
            mesh.SetNormals(normals);
            mesh.SetColors(colours);
            mesh.SetUVs(0, wings);
            mesh.SetTriangles(model.triangles, 0);
            // Beating wings reach higher and lower than the spread ones, and birds outside this box would not be drawn.
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * (2f * (reach + model.shoulderHeight)));
            mesh.UploadMeshData(true);
            return mesh;
        }

        static Vector3 Mirrored(float[] values, int i) => new Vector3(-values[i * 3], values[i * 3 + 1], values[i * 3 + 2]);

        /// <summary>Lets the corners run clockwise as seen from outside, where the normals point.</summary>
        static void TurnOutwards(int[] triangles, Vector3[] points, Vector3[] normals)
        {
            for (int i = 0; i < triangles.Length; i += 3)
            {
                int a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
                Vector3 front = Vector3.Cross(points[b] - points[a], points[c] - points[a]);
                if (Vector3.Dot(front, normals[a] + normals[b] + normals[c]) > 0f) continue;

                triangles[i + 1] = c;
                triangles[i + 2] = b;
            }
        }
    }
}
