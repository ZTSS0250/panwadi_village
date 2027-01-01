using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Contents of Assets/Maps/panwadi_map.json, except for the part "traffic": TrafficPlanBuilder reads that. Field names must match Tools/map/build-map.mjs.</summary>
    [Serializable]
    sealed class MapSource
    {
        /// <summary>Heights of the land in metres above the map's zero level: rows from south to north, each from west to east.</summary>
        [Serializable]
        public sealed class Ground
        {
            /// <summary>Points in each row, and rows.</summary>
            public int size;
            public float[] heights;
        }

        [Serializable]
        public sealed class Road
        {
            public string osmId;
            /// <summary>osm, geosadak, detected (seen by computers in satellite images), or estimate for lanes worked out from the gaps between the houses.</summary>
            public string source;
            public string type;
            /// <summary>Empty if the data has no name for it.</summary>
            public string name;
            public float width;
            /// <summary>Lanes only: stone paving instead of trodden earth. Which lanes are paved is a guess.</summary>
            public bool paved;
            public float[] points;
            /// <summary>Highway only: measured height of the road at each point.</summary>
            public float[] heights;

            public bool IsHighway => type == "trunk";
            public bool IsLane => type == "lane";
            /// <summary>A way between the fields.</summary>
            public bool IsTrack => type == "track";
        }

        [Serializable]
        public sealed class Railway
        {
            public string osmId;
            public float gauge;
            public bool electrified;
            public float[] points;
            /// <summary>Measured height of the track at each point.</summary>
            public float[] heights;
        }

        [Serializable]
        public sealed class Waterway
        {
            public string osmId;
            public string type;
            public float width;
            /// <summary>Runs downstream.</summary>
            public float[] points;
            /// <summary>Lowest ground of the valley next to each point.</summary>
            public float[] bed;

            /// <summary>The stream south of the village is dry in winter as far as anybody can tell.</summary>
            public bool HasWater => type == "river";
        }

        [Serializable]
        public sealed class Pond
        {
            /// <summary>Edge of the water in December, clockwise on the map.</summary>
            public float[] points;
            /// <summary>Edge of the water after a good monsoon.</summary>
            public float[] shore;
            public float level;
        }

        [Serializable]
        public sealed class Field
        {
            /// <summary>crop, grass, trees or bare.</summary>
            public string use;
            /// <summary>Share of the soil that the plants hide, 0 to 1.</summary>
            public float green;
            public float[] points;
        }

        /// <summary>The part of a road that climbs over the rails.</summary>
        [Serializable]
        public sealed class LevelCrossing
        {
            public float[] points;
            /// <summary>Metres from the first point to the middle of the rails.</summary>
            public float rails;
            /// <summary>For so many metres before and after the rails the road is as high as they are.</summary>
            public float level;
            public float width;
        }

        /// <summary>A road that passes below the railway.</summary>
        [Serializable]
        public sealed class Underpass
        {
            /// <summary>Where the middle of the road meets the middle of the track.</summary>
            public float x;
            public float z;
            /// <summary>The road from well before to well after the railway.</summary>
            public float[] points;
            public float width;

            public Vector2 Middle => new Vector2(x, z);
        }

        /// <summary>The part of a road or railway that passes over the river.</summary>
        [Serializable]
        public sealed class Bridge
        {
            public float[] points;
            public float width;
            public bool isHighway;
            public bool isRailway;

            /// <summary>Highway and railway cross the whole valley. The other roads go down to the river.</summary>
            public bool IsHigh => isHighway || isRailway;
        }

        [Serializable]
        public sealed class Building
        {
            /// <summary>Outline, clockwise on the map.</summary>
            public float[] points;
            /// <summary>0 if the data does not say.</summary>
            public int floors;
            /// <summary>How likely it is an old low house under clay tiles or metal sheet, 0 to 1. Worked out from satellite data.</summary>
            public float oldLook;
            /// <summary>"blue sheet" or "grey sheet" for large roofs that a satellite picture shows, otherwise empty.</summary>
            public string roof;
            /// <summary>A spot in front of the door, or empty.</summary>
            public float[] door;
            /// <summary>For each wall 1 if there is open space in front of it, 0 if the next house hides it, 2 if the next house hides most of it.</summary>
            public int[] open;
            /// <summary>For each wall: metres in front of it that a platform may take up without being in the way.</summary>
            public float[] yard;

            /// <summary>The middle of the house if nobody could tell where its door is.</summary>
            public Vector2 FrontDoor => door != null && door.Length == 2 ? new Vector2(door[0], door[1]) : Polygon.Centre(ToPoints(points));
        }

        /// <summary>A round platform to sit on around a big tree. The tree is real, the platform is invented.</summary>
        [Serializable]
        public sealed class TreePlatform
        {
            public float x;
            public float z;
            public float radius;
            /// <summary>Radius of the tree's trunk.</summary>
            public float trunk;
        }

        /// <summary>That the village has a few temples is known. Which kind and where is a guess unless "verified" says otherwise.</summary>
        [Serializable]
        public sealed class Temple
        {
            /// <summary>hall, dome, porch or wayside, see TempleMesh.</summary>
            public string kind;
            public float x;
            public float z;
            /// <summary>Where the front looks, in degrees clockwise from north.</summary>
            public float heading;
            public bool verified;
        }

        [Serializable]
        public sealed class Landmark
        {
            public string id;
            public string label;
            public float x;
            public float z;
            public float headingDegrees;
            public float accuracy;
            public bool verified;
            public string note;
        }

        public string name;
        public double originLat;
        public double originLon;
        public float minX;
        public float maxX;
        public float minZ;
        public float maxZ;
        public string attribution;
        public Ground ground;
        public Road[] roads;
        public Railway[] railways;
        public Waterway[] waterways;
        public Pond[] ponds;
        public LevelCrossing[] crossings;
        public Underpass[] underpasses;
        public Bridge[] bridges;
        public Building[] buildings;
        /// <summary>Two numbers for each power pole: metres east and metres north. That there are poles is likely; where they stand is invented.</summary>
        public float[] poles;
        /// <summary>Two numbers for each wire: the poles it joins.</summary>
        public int[] wires;
        public TreePlatform[] treePlatforms;
        public Temple[] temples;
        public Field[] fields;
        /// <summary>Four numbers for each tree: metres east, metres north, height and radius of the crown.</summary>
        public float[] trees;
        public Landmark[] landmarks;

        /// <summary>Map area: x is east, y is north.</summary>
        public Rect Bounds => Rect.MinMaxRect(minX, minZ, maxX, maxZ);

        public static MapSource Load(string path)
        {
            if (!File.Exists(path)) throw new FileNotFoundException($"{path} is missing. Run: node Tools/map/build-map.mjs", path);

            var map = JsonUtility.FromJson<MapSource>(File.ReadAllText(path));
            if (map.buildings == null || map.buildings.Length == 0) throw new InvalidDataException($"{path} contains no buildings.");
            if (map.ground == null || map.trees == null || map.fields == null || map.ponds == null || map.underpasses == null || map.poles == null || map.wires == null || map.treePlatforms == null || map.temples == null) throw new InvalidDataException($"{path} is from an older version. Run: node Tools/map/build-map.mjs");
            return map;
        }

        public static List<Vector2> ToPoints(float[] flat)
        {
            var points = new List<Vector2>(flat.Length / 2);
            for (int i = 0; i + 1 < flat.Length; i += 2) points.Add(new Vector2(flat[i], flat[i + 1]));
            return points;
        }
    }
}
