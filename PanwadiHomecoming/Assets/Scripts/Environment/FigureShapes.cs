using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi
{
    /// <summary>One person of the village: the body, everything it can do, and colours for the clothes.</summary>
    public sealed class FigureShape
    {
        public string Name;
        public Mesh Detailed;
        /// <summary>The same body with a quarter of the triangles, for the distance.</summary>
        public Mesh Simple;
        /// <summary>How the bones move the skin around them. Each row is one picture of a movement, and in it three pixels for each bone are the rows of a matrix.</summary>
        public Texture2D Postures;
        public Dictionary<string, Movement> Movements;
        /// <summary>Colours to choose from for the first garment and for the second, as linear light.</summary>
        public Vector4[] FirstColours;
        public Vector4[] SecondColours;

        /// <summary>A movement, or a posture that is held, as rows of the texture.</summary>
        public sealed class Movement
        {
            public int FirstRow;
            public int Frames;
            /// <summary>Pictures each second.</summary>
            public float Rate;
            /// <summary>Metres each second at which the feet do not slide over the ground, 0 for whoever stays in place.</summary>
            public float Speed;

            /// <summary>The two rows between which the body is, and how far it is from the first to the second, 0 to 1.</summary>
            public Vector4 MomentAt(float seconds)
            {
                float at = Mathf.Repeat(seconds * Rate, Frames);
                int frame = Mathf.Min((int)at, Frames - 1);
                return new Vector4(FirstRow + frame, FirstRow + (frame + 1) % Frames, at - frame);
            }
        }
    }

    /// <summary>
    /// Builds the people from the files in Assets/Models/People. In these files a person looks towards +z and x points to his left.
    /// In Unity x points to the right, so everything is mirrored here.
    /// </summary>
    public static class FigureShapes
    {
        const int RowsPerBone = 3;

        static readonly VertexAttributeDescriptor[] CornerLayout =
        {
            new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.Float32, 3),
            new VertexAttributeDescriptor(VertexAttribute.Normal, VertexAttributeFormat.SNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.UNorm16, 2),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord1, VertexAttributeFormat.UNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord2, VertexAttributeFormat.UNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord3, VertexAttributeFormat.UNorm8, 4)
        };

        /// <summary>One corner of a mesh, laid out as CornerLayout says. Everything after the position is packed into four bytes, as in the file.</summary>
        [StructLayout(LayoutKind.Sequential)]
        struct Corner
        {
            public Vector3 Position;
            public uint Normal;
            /// <summary>Its place in the picture of the figure.</summary>
            public uint Uv;
            /// <summary>Whether it is cloth, and how much of the sky it sees.</summary>
            public uint Look;
            /// <summary>Up to four bones that move it, and how much each of them does. Whichever does most comes first.</summary>
            public uint Bones;
            public uint Shares;
        }

        /// <summary>The field names of the headers must match PhonePreview/tools/people.html.</summary>
        [Serializable]
        sealed class FigureHeader
        {
            public string name;
            /// <summary>Length of a leg in metres.</summary>
            public float legs;
            public Garments colours;
            public Level[] levels;
            public Clip[] clips;
            public Bone[] bones;
        }

        [Serializable]
        sealed class MovementsHeader
        {
            public Clip[] clips;
            public string[] bones;
        }

        [Serializable]
        sealed class Garments
        {
            public string[] first;
            public string[] second;
        }

        [Serializable]
        sealed class Level
        {
            public int vertices;
            public int indices;
        }

        [Serializable]
        sealed class Clip
        {
            public string name;
            public float rate;
            public int frames;
            /// <summary>Lengths of a leg each second.</summary>
            public float speed;
        }

        [Serializable]
        sealed class Bone
        {
            /// <summary>Number of the bone that carries it, always a smaller one than its own. -1 for the root.</summary>
            public int parent;
            public float[] place;
            public float[] turn;
        }

        /// <summary>How the bones stand in each picture of a movement, mirrored.</summary>
        sealed class Recording
        {
            public Clip Clip;
            /// <summary>Where the root is, in lengths of a leg.</summary>
            public Vector3[] Places;
            /// <summary>How each bone is turned against the one that carries it, one picture after the other.</summary>
            public Quaternion[] Turns;
        }

        /// <param name="wanted">Names of the movements to take from the file that all figures share. Each figure gets those that suit it.</param>
        public static List<FigureShape> Load(TextAsset[] figures, TextAsset movements, string[] wanted)
        {
            var shared = new List<Recording>();
            if (wanted.Length > 0)
            {
                var reader = new Reader(movements);
                var header = reader.TakeHeader<MovementsHeader>();
                shared = reader.TakeRecordings(header.clips, header.bones.Length, wanted);
                if (shared.Count != wanted.Length) throw new InvalidOperationException($"{movements.name}.bytes does not have all of these movements, or one is named twice: {string.Join(", ", wanted)}.");
            }

            var shapes = new List<FigureShape>();
            foreach (TextAsset file in figures) shapes.Add(Build(file, shared));
            return shapes;
        }

        static FigureShape Build(TextAsset file, List<Recording> shared)
        {
            var reader = new Reader(file);
            var header = reader.TakeHeader<FigureHeader>();
            Bone[] bones = header.bones;
            var world = new Matrix4x4[bones.Length];
            Stand(bones, MirroredPlace(bones[0].place, 0), Array.ConvertAll(bones, bone => MirroredTurn(bone.turn[0], bone.turn[1], bone.turn[2], bone.turn[3])), 0, world);
            Vector3[] joints = Array.ConvertAll(world, bone => bone.GetPosition());
            Matrix4x4[] backs = Array.ConvertAll(world, bone => bone.inverse);

            // How far away from its joint each bone moves the skin, in metres.
            var reaches = new float[bones.Length];
            Mesh detailed = BuildMesh(reader, header.levels[0], joints, reaches), simple = BuildMesh(reader, header.levels[1], joints, reaches);

            // Women and girls have movements of their own, which the names of the movements begin with.
            string kind = header.name.StartsWith("woman", StringComparison.Ordinal) || header.name.StartsWith("girl", StringComparison.Ordinal) ? "f_" : "m_";
            List<Recording> recordings = reader.TakeRecordings(header.clips, bones.Length);
            recordings.AddRange(shared.FindAll(recording => recording.Clip.name.StartsWith(kind, StringComparison.Ordinal)));
            if (recordings.Count == 0) throw new InvalidOperationException($"{file.name}.bytes has no posture of its own, so this figure needs a movement whose name begins with \"{kind}\".");

            var movements = new Dictionary<string, FigureShape.Movement>();
            int rows = 0;
            foreach (Recording recording in recordings)
            {
                Clip clip = recording.Clip;
                movements.Add(clip.name, new FigureShape.Movement { FirstRow = rows, Frames = clip.frames, Rate = clip.rate, Speed = clip.speed * header.legs });
                rows += clip.frames;
            }

            // The skin around a bone moves as if it had been led back to where the bone was made, and from there to where it is now.
            var pixels = new Vector4[rows * bones.Length * RowsPerBone];
            var bounds = new Bounds();
            int at = 0;
            foreach (Recording recording in recordings)
            {
                for (int frame = 0; frame < recording.Places.Length; frame++)
                {
                    Stand(bones, recording.Places[frame] * header.legs, recording.Turns, frame * bones.Length, world);
                    for (int i = 0; i < bones.Length; i++)
                    {
                        Matrix4x4 skin = world[i] * backs[i];
                        for (int row = 0; row < RowsPerBone; row++) pixels[at++] = skin.GetRow(row);
                        bounds.Encapsulate(new Bounds(world[i].GetPosition(), Vector3.one * (2f * reaches[i])));
                    }
                }
            }

            foreach (Mesh mesh in new[] { detailed, simple })
            {
                mesh.name = $"Person_{header.name}";
                // Large enough for every posture, because people outside this box would not be drawn.
                mesh.bounds = bounds;
                mesh.UploadMeshData(true);
            }

            return new FigureShape
            {
                Name = header.name, Detailed = detailed, Simple = simple, Postures = BuildTexture(header.name, bones.Length * RowsPerBone, rows, pixels), Movements = movements,
                FirstColours = Array.ConvertAll(header.colours.first, LinearLight), SecondColours = Array.ConvertAll(header.colours.second, LinearLight)
            };
        }

        /// <summary>Finds out where all bones are, one after the other from the root to the hands and feet.</summary>
        static void Stand(Bone[] bones, Vector3 root, Quaternion[] turns, int firstTurn, Matrix4x4[] world)
        {
            for (int i = 0; i < bones.Length; i++)
            {
                int parent = bones[i].parent;
                // The root is where the movement puts it, the other bones keep their lengths.
                Matrix4x4 own = Matrix4x4.TRS(parent < 0 ? root : MirroredPlace(bones[i].place, 0), turns[firstTurn + i], Vector3.one);
                world[i] = parent < 0 ? own : world[parent] * own;
            }
        }

        static Mesh BuildMesh(Reader reader, Level level, Vector3[] joints, float[] reaches)
        {
            // In this order they are in the file.
            float[] positions = reader.Take<float>(level.vertices * 3);
            uint[] normals = reader.Take<uint>(level.vertices), uvs = reader.Take<uint>(level.vertices), looks = reader.Take<uint>(level.vertices);
            uint[] bones = reader.Take<uint>(level.vertices), shares = reader.Take<uint>(level.vertices);
            ushort[] triangles = reader.Take<ushort>(level.indices);

            var corners = new Corner[level.vertices];
            for (int i = 0; i < corners.Length; i++)
            {
                Vector3 position = MirroredPlace(positions, i);
                corners[i] = new Corner { Position = position, Normal = MirroredNormal(normals[i]), Uv = uvs[i], Look = looks[i], Bones = bones[i], Shares = shares[i] };
                for (int bits = 0; bits < 32 && (shares[i] >> bits & 0xff) > 0; bits += 8)
                {
                    uint bone = bones[i] >> bits & 0xff;
                    reaches[bone] = Mathf.Max(reaches[bone], Vector3.Distance(joints[bone], position));
                }
            }

            // In the mirror the corners of a triangle run the other way round.
            for (int i = 0; i < triangles.Length; i += 3) (triangles[i + 1], triangles[i + 2]) = (triangles[i + 2], triangles[i + 1]);

            var mesh = new Mesh();
            mesh.SetVertexBufferParams(corners.Length, CornerLayout);
            mesh.SetVertexBufferData(corners, 0, 0, corners.Length);
            mesh.SetTriangles(triangles, 0, false);
            return mesh;
        }

        static Texture2D BuildTexture(string name, int width, int height, Vector4[] pixels)
        {
            var texture = new Texture2D(width, height, TextureFormat.RGBAFloat, false, true) { name = $"Postures_{name}", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
            texture.SetPixelData(pixels, 0);
            texture.Apply(false, true);
            return texture;
        }

        static Vector4 LinearLight(string colour) =>
            ColorUtility.TryParseHtmlString(colour, out Color parsed) ? (Vector4)parsed.linear : throw new FormatException($"\"{colour}\" is not a colour.");

        static Vector3 MirroredPlace(float[] values, int i) => new Vector3(-values[i * 3], values[i * 3 + 1], values[i * 3 + 2]);

        static Quaternion MirroredTurn(float x, float y, float z, float w) => new Quaternion(x, -y, -z, w).normalized;

        /// <summary>x is in the lowest byte, as a number from -127 to 127.</summary>
        static uint MirroredNormal(uint normal) => (normal & 0xffffff00) | (byte)-(sbyte)normal;

        /// <summary>Goes through a file: the length of the header, the header as JSON, and then lists of numbers. All of them begin at a multiple of four bytes.</summary>
        sealed class Reader
        {
            readonly byte[] bytes;
            int at;

            public Reader(TextAsset file) => bytes = file.bytes;

            public T TakeHeader<T>()
            {
                int length = Take<int>(1)[0];
                string text = Encoding.UTF8.GetString(bytes, at, length);
                at += length;
                return JsonUtility.FromJson<T>(text);
            }

            public T[] Take<T>(int count) where T : struct
            {
                var numbers = new T[count];
                int length = Buffer.ByteLength(numbers);
                Buffer.BlockCopy(bytes, at, numbers, 0, length);
                at += (length + 3) / 4 * 4;
                return numbers;
            }

            /// <param name="wanted">Names of those that are kept. Without it all are kept.</param>
            public List<Recording> TakeRecordings(Clip[] clips, int bones, string[] wanted = null)
            {
                var recordings = new List<Recording>();
                foreach (Clip clip in clips)
                {
                    float[] places = Take<float>(clip.frames * 3);
                    short[] turns = Take<short>(clip.frames * bones * 4);
                    if (wanted != null && Array.IndexOf(wanted, clip.name) < 0) continue;

                    var recording = new Recording { Clip = clip, Places = new Vector3[clip.frames], Turns = new Quaternion[clip.frames * bones] };
                    for (int i = 0; i < recording.Places.Length; i++) recording.Places[i] = MirroredPlace(places, i);
                    for (int i = 0; i < recording.Turns.Length; i++) recording.Turns[i] = MirroredTurn(turns[i * 4], turns[i * 4 + 1], turns[i * 4 + 2], turns[i * 4 + 3]);
                    recordings.Add(recording);
                }

                return recordings;
            }
        }
    }
}
