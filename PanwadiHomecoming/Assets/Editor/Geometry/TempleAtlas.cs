using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Where each part lies in temple_atlas.png. The picture and the list both come from Tools/art/temple-atlas.mjs.</summary>
    sealed class TempleAtlas
    {
        public const string Path = "Assets/Textures/Environment/temple_atlas.json";

        [Serializable]
        public sealed class Part
        {
            public string name;
            public float x;
            public float y;
            public float width;
            public float height;
        }

        [Serializable]
        public sealed class Contents
        {
            public Part[] parts;
        }

        readonly Dictionary<string, Rect> parts = new Dictionary<string, Rect>();

        public TempleAtlas()
        {
            if (!File.Exists(Path)) throw new FileNotFoundException($"{Path} is missing. Run: node Tools/art/make-textures.mjs temple", Path);
            foreach (Part part in JsonUtility.FromJson<Contents>(File.ReadAllText(Path)).parts) parts.Add(part.name, new Rect(part.x, part.y, part.width, part.height));
        }

        public Rect this[string name] => parts[name];

        /// <summary>A piece of a part. All four numbers are shares of it, counted from its lower left corner.</summary>
        public static Rect Piece(Rect part, float left, float bottom, float width, float height) =>
            new Rect(part.x + part.width * left, part.y + part.height * bottom, part.width * width, part.height * height);
    }
}
