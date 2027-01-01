using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi
{
    /// <summary>What a part of a vehicle is. The first three are the names in the files.</summary>
    public enum VehiclePart
    {
        Body,
        /// <summary>Only some trolleys are loaded.</summary>
        Load,
        /// <summary>The leg that a trolley stands on without a tractor.</summary>
        Leg,
        Wheel
    }

    /// <summary>A model of a vehicle, ready to be drawn. All places are metres from its middle on the road, with x to the right, y up and z to the front.</summary>
    public sealed class VehicleShape
    {
        /// <summary>What the file says. The places in it are not mirrored.</summary>
        public VehicleModel Model;
        public Part[] Parts;
        /// <summary>Paints to choose from, as linear light.</summary>
        public Vector4[] Paints;
        /// <summary>Where the headlights and the tail lights are.</summary>
        public Vector3[] Lamps, Tails;

        public sealed class Part
        {
            public VehiclePart Kind;
            public Mesh Detailed;
            /// <summary>The same with few flat triangles, for the distance.</summary>
            public Mesh Simple;
            /// <summary>The middle of each wheel that looks like this, and their radius. Empty for everything else.</summary>
            public Vector3[] Wheels;
            public float Radius;
        }
    }

    /// <summary>
    /// Builds the vehicles from the files in Assets/Models/Vehicles. In these files a vehicle looks towards +z and x points to its left.
    /// In Unity x points to the right, so everything is mirrored here. The pictures need no change, and their lettering can still be read.
    /// </summary>
    public static class VehicleShapes
    {
        static readonly VertexAttributeDescriptor[] CornerLayout =
        {
            new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.Float32, 3),
            new VertexAttributeDescriptor(VertexAttribute.Normal, VertexAttributeFormat.SNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.UNorm16, 2),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord1, VertexAttributeFormat.UNorm8, 4)
        };

        /// <summary>One corner of a mesh, laid out as CornerLayout says. Everything after the position is packed into four bytes, as in the file.</summary>
        [StructLayout(LayoutKind.Sequential)]
        struct Corner
        {
            public Vector3 Position;
            public uint Normal;
            /// <summary>Its place in the picture of the model.</summary>
            public uint Uv;
            /// <summary>How much it mirrors, whether the paint covers it, and how much of the sky it sees.</summary>
            public uint Look;
        }

        public static VehicleShape Load(TextAsset file)
        {
            byte[] bytes = file.bytes;
            VehicleModel model = VehicleModel.Read(bytes, out int at);
            var parts = new VehicleShape.Part[model.parts.Length];
            for (int i = 0; i < parts.Length; i++)
            {
                VehicleModel.Part part = model.parts[i];
                string name = $"Vehicle_{model.kind}_{part.name}";
                parts[i] = new VehicleShape.Part
                {
                    Kind = KindOf(part, name), Radius = part.radius, Wheels = Array.ConvertAll(part.places, Mirrored),
                    Detailed = BuildMesh(name, bytes, ref at, part.levels[0]), Simple = BuildMesh($"{name}_simple", bytes, ref at, part.levels[1])
                };
            }

            return new VehicleShape
            {
                Model = model, Parts = parts, Paints = Array.ConvertAll(model.colours, LinearLight), Lamps = Array.ConvertAll(model.lamps, Mirrored), Tails = Array.ConvertAll(model.tails, Mirrored)
            };
        }

        static VehiclePart KindOf(VehicleModel.Part part, string name)
        {
            if (part.places.Length > 0) return VehiclePart.Wheel;
            return Enum.TryParse(part.name, true, out VehiclePart kind) ? kind : throw new FormatException($"Nobody knows when \"{name}\" can be seen.");
        }

        static Mesh BuildMesh(string name, byte[] file, ref int at, VehicleModel.Level level)
        {
            // In this order they are in the file.
            float[] positions = Take<float>(file, ref at, level.vertices * 3);
            uint[] normals = Take<uint>(file, ref at, level.vertices), uvs = Take<uint>(file, ref at, level.vertices), looks = Take<uint>(file, ref at, level.vertices);
            ushort[] triangles = Take<ushort>(file, ref at, level.indices);

            var corners = new Corner[level.vertices];
            for (int i = 0; i < corners.Length; i++)
            {
                corners[i] = new Corner { Position = Mirrored(new Vector3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2])), Normal = MirroredNormal(normals[i]), Uv = uvs[i], Look = looks[i] };
            }

            // In the mirror the corners of a triangle run the other way round.
            for (int i = 0; i < triangles.Length; i += 3) (triangles[i + 1], triangles[i + 2]) = (triangles[i + 2], triangles[i + 1]);

            var mesh = new Mesh { name = name };
            mesh.SetVertexBufferParams(corners.Length, CornerLayout);
            mesh.SetVertexBufferData(corners, 0, 0, corners.Length);
            mesh.SetTriangles(triangles, 0);
            mesh.UploadMeshData(true);
            return mesh;
        }

        /// <summary>The next numbers of the file. Every list of them begins at a multiple of four bytes.</summary>
        static T[] Take<T>(byte[] file, ref int at, int count) where T : struct
        {
            var numbers = new T[count];
            int length = Buffer.ByteLength(numbers);
            Buffer.BlockCopy(file, at, numbers, 0, length);
            at += (length + 3) / 4 * 4;
            return numbers;
        }

        static Vector4 LinearLight(string colour) =>
            ColorUtility.TryParseHtmlString(colour, out Color parsed) ? (Vector4)parsed.linear : throw new FormatException($"\"{colour}\" is not a colour.");

        static Vector3 Mirrored(Vector3 place) => new Vector3(-place.x, place.y, place.z);

        /// <summary>x is in the lowest byte, as a number from -127 to 127.</summary>
        static uint MirroredNormal(uint normal) => (normal & 0xffffff00) | (byte)-(sbyte)normal;
    }
}
