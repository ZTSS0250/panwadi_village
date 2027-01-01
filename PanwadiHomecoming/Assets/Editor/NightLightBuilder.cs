using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// What shines at night: lamps on some of the power poles, bulbs above doors and in temples, and the light of the rooms behind the windows.
    /// Which poles and which houses have light is invented.
    /// </summary>
    static class NightLightBuilder
    {
        /// <summary>A lamp that burns all night.</summary>
        public readonly struct Lamp
        {
            // Most lamps hang about so high above the ground, as a share of their reach, and the ground right below gets so much light.
            const float HeightShare = 0.45f, StrengthBelow = 0.665f;

            public readonly Vector3 Position;
            /// <summary>So many metres around it are lit.</summary>
            public readonly float Reach;
            /// <summary>Where Unity's light stands, and how much light arrives one metre away from it.</summary>
            public readonly Vector3 LightPosition;
            public readonly float Strength;

            /// <summary>A lamp that hangs in the open, with the light right in it.</summary>
            public Lamp(Vector3 position, float reach) : this(position, reach, position, StrengthBelow * (reach * HeightShare) * (reach * HeightShare)) { }

            public Lamp(Vector3 position, float reach, Vector3 lightPosition, float strength)
            {
                Position = position;
                Reach = reach;
                LightPosition = lightPosition;
                Strength = strength;
            }
        }

        public const float StreetReach = 14f, DoorReach = 5.5f;
        /// <summary>The windows go dark in so many groups, one after the other.</summary>
        public const int WindowGroups = 3;

        // The picture window_light.png: 4 x 4 cells, one for each look of a wall. Each shows this square of the window's cell in the atlas, in metres. Keep in step with Tools/art/building-atlas.mjs.
        const int PicturesAcross = 4;
        const float PictureFrom = 0.85f, PictureTo = 2.15f;

        /// <summary>All lamps of the last map that was built.</summary>
        public static readonly List<Lamp> Lamps = new List<Lamp>();

        public static void Build(MapSource map, House[] houses, LandUse land, Transform parent)
        {
            Lamps.Clear();
            MeshBuffer holders = new MeshBuffer(), glass = new MeshBuffer();
            AppendStreetLamps(holders, glass, map, land);
            foreach (House house in houses) AppendDoorLamp(holders, glass, house, houses);
            foreach (MapPrefabBuilder.PlacedTemple temple in MapPrefabBuilder.Temples) AppendTempleLamps(glass, temple);
            MapPrefabBuilder.AddFlat("Lamps_holders", parent, holders, ArtAssets.Steel, false);
            MeshRenderer lampGlass = MapPrefabBuilder.AddFlat("Lamps_glass", parent, glass, ArtAssets.LampGlass, false);

            var windows = new MeshRenderer[WindowGroups];
            for (int group = 0; group < WindowGroups; group++)
            {
                var mesh = new MeshBuffer();
                foreach (House house in houses)
                {
                    if (Mathf.FloorToInt(house.Chance(41) * WindowGroups) == group) AppendWindows(mesh, house);
                }

                windows[group] = MapPrefabBuilder.AddFlat($"Windows_lit_{group}", parent, mesh, ArtAssets.WindowLight, false);
                // It is day in the editor. NightLights lights them in the running game.
                windows[group].enabled = false;
            }

            parent.gameObject.AddComponent<NightLights>().SetUp(Lamps.ConvertAll(lamp => lamp.Position).ToArray(), Lamps.ConvertAll(lamp => lamp.Reach).ToArray(),
                Lamps.ConvertAll(lamp => lamp.LightPosition).ToArray(), Lamps.ConvertAll(lamp => lamp.Strength).ToArray(), lampGlass, windows);
        }

        /// <summary>A lamp on an arm that reaches out over the lane.</summary>
        static void AppendStreetLamps(MeshBuffer holders, MeshBuffer glass, MapSource map, LandUse land)
        {
            const float share = 0.55f, height = 6.1f, arm = 1.1f, rise = 0.22f, farthestLane = 14f;
            List<List<Vector2>> ways = new List<MapSource.Road>(map.roads).ConvertAll(road => MapSource.ToPoints(road.points));
            List<Vector2> poles = MapSource.ToPoints(map.poles);
            foreach (Vector2 pole in poles)
            {
                if (Mathf.PerlinNoise(pole.x * 7.31f, pole.y * 5.17f) > share) continue;

                Vector2 nearest = pole;
                float best = farthestLane;
                foreach (List<Vector2> way in ways)
                {
                    float away = MapLine.Distance(way, pole, out float travelled);
                    if (away >= best) continue;
                    best = away;
                    nearest = MapLine.PointAfter(way, travelled, out _);
                }

                Vector2 direction = (nearest - pole).normalized;
                if (direction.sqrMagnitude < 0.5f) continue;

                Vector3 along = new Vector3(direction.x, 0f, direction.y), across = new Vector3(direction.y, 0f, -direction.x);
                Vector3 foot = new Vector3(pole.x, land.GroundHeight(pole.x, pole.y) + height, pole.y), end = foot + along * arm + Vector3.up * rise;
                Vector3 half = (end - foot) * 0.5f, up = Vector3.Cross(half.normalized, across);
                holders.AddBox(foot + half, across * 0.022f, up * 0.022f, half);
                holders.AddBox(end + half.normalized * 0.2f, across * 0.085f, up * 0.03f, half.normalized * 0.24f);
                glass.AddBox(end + half.normalized * 0.22f - up * 0.036f, across * 0.06f, up * 0.008f, half.normalized * 0.17f);
                Lamps.Add(new Lamp(end + half.normalized * 0.22f - up * 0.06f, StreetReach));
            }
        }

        /// <summary>
        /// A bare bulb on the wall above the door. Unity's light stands further out, because so close to the wall it would turn the wall white.
        /// For the same reason it hangs lower than the bulb if there is a balcony above the door.
        /// </summary>
        static void AppendDoorLamp(MeshBuffer holders, MeshBuffer glass, House house, House[] houses)
        {
            const float share = 0.4f, highest = 2.5f, belowEaves = 0.16f, away = 0.11f, belowBalcony = 0.5f, strengthOnWall = 1.25f;
            if (house.Front < 0 || house.Chance(42) > share) return;

            Vector2 outwards = house.Outwards(house.Front);
            float height = Mathf.Min(highest, house.WallHeight - belowEaves);
            Vector3 bulb = BuildingMesh.Lift(house.Doorway + outwards * away, house.Floor + height);
            Vector3 right = new Vector3(outwards.y, 0f, -outwards.x), forward = new Vector3(outwards.x, 0f, outwards.y);
            holders.AddBox(bulb - forward * (away * 0.5f) + Vector3.up * 0.06f, right * 0.03f, Vector3.up * 0.022f, forward * (away * 0.5f));
            glass.AddBox(bulb, right * 0.032f, Vector3.up * 0.045f, forward * 0.032f);
            float room = RoomForLight(house, houses);
            Vector3 light = BuildingMesh.Lift(house.Doorway + outwards * room, house.Floor + height - (house.HasBalcony ? belowBalcony : 0f));
            Lamps.Add(new Lamp(bulb + forward * 0.05f, DoorReach, light, strengthOnWall * room * room));
        }

        /// <summary>Metres between the wall with the door and the light: no other wall is closer to the light. Where a wall stands opposite the door, that is half of the way there.</summary>
        static float RoomForLight(House house, House[] houses)
        {
            const float most = 1.2f, mostBelowBalcony = 0.7f, least = 0.3f, step = 0.05f, same = 0.01f;
            Vector2 outwards = house.Outwards(house.Front);
            float room = house.HasBalcony ? mostBelowBalcony : most;
            while (room > least && System.Array.Exists(houses, IsCloser)) room -= step;
            return room;

            bool IsCloser(House other)
            {
                Vector2 light = house.Doorway + outwards * room;
                return (Polygon.Nearest(other.Outline, light) - light).magnitude < room - same;
            }
        }

        /// <summary>The bulbs and oil lamps that belong to a temple. MapPrefabBuilder has built the temples before.</summary>
        static void AppendTempleLamps(MeshBuffer glass, MapPrefabBuilder.PlacedTemple temple)
        {
            MeshBuffer own = temple.Mesh.Glass;
            int first = glass.Vertices.Count;
            for (int i = 0; i < own.Vertices.Count; i++) glass.AddVertex(temple.ToMap(own.Vertices[i]), temple.Turn(own.Normals[i]), own.Uvs[i]);
            foreach (int corner in own.Triangles) glass.Triangles.Add(first + corner);
            foreach (Lamp lamp in temple.Mesh.Lamps) Lamps.Add(new Lamp(temple.ToMap(lamp.Position), lamp.Reach, temple.ToMap(lamp.LightPosition), lamp.Strength));
        }

        /// <summary>Pictures of the light, a little in front of the painted windows.</summary>
        static void AppendWindows(MeshBuffer mesh, House house)
        {
            const float atHome = 0.6f, lit = 0.65f, away = 0.03f;
            if (house.Chance(40) > atHome) return;

            for (int wall = 0; wall < house.Outline.Count; wall++)
            {
                Vector2 start = house.Start(wall), along = (house.End(wall) - start).normalized, outwards = house.Outwards(wall) * away;
                for (int floor = 0; floor < house.Floors; floor++)
                {
                    WallLook look = house.LookOf(wall, floor);
                    // These have wooden shutters, closed for the night.
                    if (look == WallLook.WhitewashedMud || look == WallLook.Limewash || look == WallLook.StainedCement) continue;

                    foreach (House.Window window in house.Windows(wall, floor))
                    {
                        if (house.Chance(1000 + wall * 40 + floor * 20 + window.Index) > lit) continue;

                        const float size = 1f / PicturesAcross;
                        var picture = new Rect((int)look % PicturesAcross * size, 1f - ((int)look / PicturesAcross + 1) * size, size, size);
                        if (window.IsMirrored) picture = new Rect(picture.xMax, picture.yMin, -size, size);
                        BuildingMesh.AppendPanel(mesh, start + along * window.Along(window.IsMirrored ? PictureFrom : PictureTo) + outwards, start + along * window.Along(window.IsMirrored ? PictureTo : PictureFrom) + outwards,
                            house.Floor + window.Height(PictureFrom), house.Floor + window.Height(PictureTo), picture);
                    }
                }
            }
        }
    }
}
