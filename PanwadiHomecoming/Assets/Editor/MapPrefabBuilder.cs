using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// Builds the village prefab from Assets/Maps/panwadi_map.json. Everything in the prefab and in Assets/Maps/Generated
    /// is replaced on each run, so add hand-made objects to the scene, not to this prefab.
    /// </summary>
    static class MapPrefabBuilder
    {
        public const string PrefabPath = "Assets/Prefabs/Environment/PanwadiMap.prefab";
        public const string DefinitionPath = "Assets/Maps/PanwadiMap.asset";

        const string DataPath = "Assets/Maps/panwadi_map.json";
        const string GeneratedFolder = "Assets/Maps/Generated";
        const string MeshPath = GeneratedFolder + "/PanwadiMeshes.asset";
        const string TerrainPath = GeneratedFolder + "/PanwadiTerrain.asset";
        const string TreeFolder = "Assets/Prefabs/Environment/Trees";

        const float BuildingChunk = 128f;
        const float LargeChunk = 256f;
        const float LowestGround = -16f;
        const float GroundRange = 32f;
        // Roads are drawn as slabs that reach so far into the ground.
        const float RoadBottom = -0.25f;
        // Share of a tree's height that stops the player.
        const float TrunkTop = 0.5f;
        const float RailHeight = 0.17f;

        /// <summary>Spots on poles and wires where birds can sit, from the last map that was built.</summary>
        public static readonly List<Vector3> Perches = new List<Vector3>();

        public static void Build()
        {
            MapSource map = MapSource.Load(DataPath);
            if (AssetDatabase.IsValidFolder(GeneratedFolder)) AssetDatabase.DeleteAsset(GeneratedFolder);
            EditorAssets.EnsureFolder(GeneratedFolder);

            var root = new GameObject("PanwadiMap");
            try
            {
                var land = new LandUse(map);
                Terrain terrain = BuildTerrain(map, land, root.transform);
                PlantTrees(map, terrain);
                Transform roads = Group("Roads", root.transform);
                House[] houses = System.Array.ConvertAll(map.buildings, building => new House(building, land));
                BuildRoads(map, land, roads);
                BuildLanes(map, houses, land, roads);
                BuildLevelCrossings(map, land, roads);
                BuildBridges(map, land, roads);
                BuildUnderpasses(map, land, roads);
                BuildRailways(map, land, Group("Railway", root.transform));
                BuildWater(map, Group("Water", root.transform));
                BuildBuildings(houses, Group("Buildings", root.transform));
                BuildPowerLines(map, houses, land, Group("PowerLines", root.transform));
                BuildTreePlatforms(map, land, root.transform);
                BuildTemples(map, land, Group("Temples", root.transform));
                NightLightBuilder.Build(map, houses, land, Group("NightLights", root.transform));
                root.AddComponent<BirdPerches>().SetUp(Perches.ToArray());
                AddSoundSpots(map, houses, root);
                BuildLandmarks(map, land, Group("Landmarks", root.transform));
                BuildEdges(map.Bounds, Group("MapEdges", root.transform));
            }
            catch
            {
                Object.DestroyImmediate(root);
                throw;
            }

            EditorAssets.SaveAsPrefab(root, PrefabPath);
            UpdateDefinition(map);
            AssetDatabase.SaveAssets();
            Debug.Log($"Panwadi map built: {map.buildings.Length} houses, {map.roads.Length} pieces of road and lane, {map.trees.Length / 4} trees.");
        }

        static Terrain BuildTerrain(MapSource map, LandUse land, Transform parent)
        {
            const int heightResolution = 1025, coverResolution = LandUse.CoverResolution;
            Rect bounds = map.Bounds;

            var heights = new float[heightResolution, heightResolution];
            for (int row = 0; row < heightResolution; row++)
            {
                for (int column = 0; column < heightResolution; column++)
                {
                    float x = bounds.xMin + bounds.width * column / (heightResolution - 1);
                    float y = bounds.yMin + bounds.height * row / (heightResolution - 1);
                    heights[row, column] = (land.GroundHeight(x, y) - LowestGround) / GroundRange;
                }
            }

            var cover = new float[coverResolution, coverResolution, 4];
            for (int row = 0; row < coverResolution; row++)
            {
                for (int column = 0; column < coverResolution; column++)
                {
                    float x = bounds.xMin + bounds.width * column / (coverResolution - 1);
                    float y = bounds.yMin + bounds.height * row / (coverResolution - 1);
                    Vector4 weights = land.GroundCover(x, y);
                    for (int layer = 0; layer < 4; layer++) cover[row, column, layer] = weights[layer];
                }
            }

            // Changing the resolution resets the size, so the size comes last.
            var data = new TerrainData
            {
                heightmapResolution = heightResolution,
                alphamapResolution = coverResolution,
                baseMapResolution = 512,
                size = new Vector3(bounds.width, GroundRange, bounds.height)
            };
            // Must be an asset before painting, otherwise the painted layers are not saved with it.
            AssetDatabase.CreateAsset(data, TerrainPath);
            data.terrainLayers = ArtAssets.GroundLayers();
            data.SetHeights(0, 0, heights);
            data.SetAlphamaps(0, 0, cover);

            GameObject ground = Terrain.CreateTerrainGameObject(data);
            ground.name = "Ground";
            ground.transform.SetParent(parent, false);
            ground.transform.localPosition = new Vector3(bounds.xMin, LowestGround, bounds.yMin);

            var terrain = ground.GetComponent<Terrain>();
            terrain.materialTemplate = ArtAssets.TerrainSurface;
            terrain.drawInstanced = true;
            // Roads lie only a few centimetres above the ground. A coarser ground would cover them from afar.
            terrain.heightmapPixelError = 5f;
            terrain.basemapDistance = 150f;
            terrain.shadowCastingMode = ShadowCastingMode.Off;
            return terrain;
        }

        static void BuildRoads(MapSource map, LandUse land, Transform parent)
        {
            for (int i = 0; i < map.roads.Length; i++)
            {
                MapSource.Road road = map.roads[i];
                if (road.IsLane) continue;

                var mesh = new MeshBuffer();
                float slope = road.IsHighway ? 0.6f : 0.45f;
                List<Vector2> line = MapSource.ToPoints(road.points);
                RibbonMesh.Append(mesh, line, new RibbonMesh.Profile
                {
                    Before = DirectionBeyond(line[0], line[1]) * -1f, After = DirectionBeyond(line[line.Count - 1], line[line.Count - 2]),
                    HalfWidth = road.width * 0.5f,
                    Ground = land.SurfaceHeight,
                    Top = road.IsHighway ? LandUse.HighwayTop : LandUse.VillageRoadTop,
                    Bottom = RoadBottom,
                    Slope = slope,
                    // The highway has a white line near its edge.
                    SideTexture = road.IsHighway ? 0f : slope / road.width,
                    SoftSides = !road.IsHighway,
                    // Tracks between the fields are trodden earth, the right half of road_lane.png.
                    StripStart = road.IsTrack ? 0.5f : 0f, StripWidth = road.IsTrack ? 0.5f : 1f,
                    TextureLength = road.IsHighway ? 9f : road.IsTrack ? 4f : 6f
                });
                AddFlat($"Road_{road.type}_{road.osmId}_{i}", parent, mesh, road.IsHighway ? ArtAssets.Highway : road.IsTrack ? ArtAssets.Lane : ArtAssets.VillageRoad, true);
            }

            // The direction of the road that goes on beyond the end of another one, or zero.
            Vector2 DirectionBeyond(Vector2 end, Vector2 beforeEnd)
            {
                const float same = 0.05f, almostStraight = 0.9f;
                foreach (MapSource.Road road in map.roads)
                {
                    if (road.IsLane) continue;

                    List<Vector2> line = MapSource.ToPoints(road.points);
                    foreach ((Vector2 start, Vector2 next) in new[] { (line[0], line[1]), (line[line.Count - 1], line[line.Count - 2]) })
                    {
                        Vector2 direction = (next - start).normalized;
                        if ((start - end).magnitude < same && Vector2.Dot(direction, (end - beforeEnd).normalized) > almostStraight) return direction;
                    }
                }

                return Vector2.zero;
            }
        }

        static void BuildLanes(MapSource map, House[] houses, LandUse land, Transform parent)
        {
            // road_lane.png shows a paved lane on the left and a lane of trodden earth on the right.
            const float lowestTop = 0.045f, step = 0.006f, meetingDistance = 4f, slope = 0.8f, pavedPicture = 0f, earthPicture = 0.5f, pictureWidth = 0.5f;

            var chunks = new SortedDictionary<string, MeshBuffer>();
            var slabs = new MeshBuffer();
            var ends = new List<(Vector2 first, Vector2 last, int level)>();
            List<(List<Vector2> line, float width)> ways = new List<MapSource.Road>(map.roads).ConvertAll(road => (MapSource.ToPoints(road.points), road.width));
            for (int i = 0; i < ways.Count; i++)
            {
                MapSource.Road road = map.roads[i];
                if (!road.IsLane) continue;

                List<Vector2> line = ways[i].line;
                Vector2 first = line[0], last = line[line.Count - 1];
                // Lanes overlap where they meet. A different height for each keeps the surfaces from flickering.
                var taken = new HashSet<int>();
                foreach ((Vector2 first, Vector2 last, int level) other in ends)
                {
                    if (Meet(first, other.first) || Meet(first, other.last) || Meet(last, other.first) || Meet(last, other.last)) taken.Add(other.level);
                }

                int level = 0;
                while (taken.Contains(level) && level < 5) level++;
                ends.Add((first, last, level));

                string key = ChunkName(line[line.Count / 2], LargeChunk);
                if (!chunks.TryGetValue(key, out MeshBuffer chunk)) chunks.Add(key, chunk = new MeshBuffer());
                var profile = new RibbonMesh.Profile
                {
                    HalfWidth = road.width * 0.5f, Ground = land.SurfaceHeight, Top = lowestTop + step * level, Bottom = RoadBottom, Slope = slope, SideTexture = slope / road.width, SoftSides = true, TextureLength = 4f,
                    StripStart = road.paved ? pavedPicture : earthPicture, StripWidth = pictureWidth
                };
                if (road.paved)
                {
                    var drain = new LaneDrain(ways, i, houses, slope);
                    line = drain.LineWithEnds();
                    // Where the drain is closed, the same strip shows the edge of a lane of earth.
                    profile.EdgeStart = LaneDrain.StripStart;
                    profile.EdgeTexture = along => (drain.IsOpen(along) ? pavedPicture : earthPicture) + pictureWidth * LaneDrain.StripStart;
                    foreach ((float along, float half) in drain.Slabs) AppendSlab(drain, along, half, road.width, profile.Top);
                }

                RibbonMesh.Append(chunk, line, profile);
            }

            foreach (KeyValuePair<string, MeshBuffer> chunk in chunks) AddFlat($"Lanes_{chunk.Key}", parent, chunk.Value, ArtAssets.Lane, true);
            if (!slabs.IsEmpty) AddFlat("Lanes_slabs", parent, slabs, ArtAssets.Concrete, true);

            // Never quite straight. The lane is level from side to side, so the height is that of its middle.
            void AppendSlab(LaneDrain drain, float along, float half, float laneWidth, float laneTop)
            {
                const float halfThickness = 0.045f, shown = 0.05f, share = 0.105f, turn = 0.09f;
                Vector2 spot = drain.Spot(along, out Vector2 direction);
                float angle = Mathf.Sin(spot.x * 7f + spot.y * 13f) * turn;
                Vector2 forward = (direction + Right(direction) * angle).normalized * half, back = spot - Right(direction) * (laneWidth * (LaneDrain.Middle - 0.5f));
                float low = land.SurfaceHeight(back.x - forward.x, back.y - forward.y), high = land.SurfaceHeight(back.x + forward.x, back.y + forward.y);
                Vector3 centre = new Vector3(spot.x, (low + high) * 0.5f + laneTop + shown - halfThickness, spot.y);
                slabs.AddBox(centre, Level(Right(forward).normalized * (laneWidth * share)), Vector3.up * halfThickness, new Vector3(forward.x, (high - low) * 0.5f, forward.y));
            }

            bool Meet(Vector2 a, Vector2 b) => (a - b).sqrMagnitude < meetingDistance * meetingDistance;
        }

        /// <summary>Ramps that take a road over the rails. The map says where the road passes the railway, but not how.</summary>
        static void BuildLevelCrossings(MapSource map, LandUse land, Transform parent)
        {
            const float deck = LandUse.BallastTop + RailHeight - 0.01f, bank = 1.1f, lane = 2.5f;
            var banks = new MeshBuffer();
            for (int i = 0; i < map.crossings.Length; i++)
            {
                MapSource.LevelCrossing crossing = map.crossings[i];
                List<Vector2> line = MapSource.ToPoints(crossing.points);
                float length = MapLine.Length(line);

                var mesh = new MeshBuffer();
                var ramp = new RibbonMesh.Profile { HalfWidth = crossing.width * 0.5f, Ground = land.SurfaceHeight, TopAlong = Height, Bottom = RoadBottom, Slope = bank, TextureLength = 6f, OnlyTop = true };
                RibbonMesh.Append(mesh, line, ramp);
                Add($"Road_crossing_{i}", parent, mesh, ArtAssets.VillageRoad, true);

                // Trodden earth: the right half of road_lane.png, which shows a lane 2.5 m wide.
                (ramp.OnlyTop, ramp.OnlySides) = (false, true);
                (ramp.StripStart, ramp.StripWidth, ramp.SideTexture, ramp.TextureLength) = (0.5f, 0.5f, bank / lane, 4f);
                RibbonMesh.Append(banks, line, ramp);

                float Height(float travelled)
                {
                    float climbed = travelled < crossing.rails
                        ? Mathf.InverseLerp(0f, crossing.rails - crossing.level, travelled)
                        : Mathf.InverseLerp(length, crossing.rails + crossing.level, travelled);
                    return Mathf.Lerp(LandUse.VillageRoadTop, deck, climbed);
                }
            }

            if (map.crossings.Length > 0) Add("Road_banks", parent, banks, ArtAssets.Lane, true);
        }

        /// <summary>
        /// Slabs on piers: high ones with a wall on both sides for highway and railway, low causeways with guide stones for the village roads.
        /// The map and the heights say where a way crosses the river and how high, but not what the bridge looks like.
        /// </summary>
        static void BuildBridges(MapSource map, LandUse land, Transform parent)
        {
            const float railwayDeck = 0.1f, longestPiece = 5f, overlap = 0.25f, wallWidth = 0.25f, stoneSpacing = 3f, footing = 1f;
            for (int i = 0; i < map.bridges.Length; i++)
            {
                MapSource.Bridge bridge = map.bridges[i];
                float road = bridge.isRailway ? railwayDeck : bridge.isHighway ? LandUse.HighwayTop : LandUse.VillageRoadTop, half = bridge.width * 0.5f + (bridge.isHighway ? 0.7f : 0.45f);
                // The road bends at other points than the deck, so it needs some room above it. On high bridges the walls start at the road and would show the gap.
                float gap = bridge.IsHigh ? 0.01f : 0.04f;
                float thickness = bridge.IsHigh ? 0.8f : 0.35f, wall = bridge.isHighway ? 0.9f : 0.25f, span = bridge.IsHigh ? 8f : 2f, pier = bridge.IsHigh ? 0.9f : 0.5f;
                List<Vector2> line = Subdivide(MapSource.ToPoints(bridge.points), longestPiece);
                var mesh = new MeshBuffer();
                for (int k = 1; k < line.Count; k++)
                {
                    Vector3 from = OnLand(line[k - 1], land), to = OnLand(line[k], land), centre = (from + to) * 0.5f;
                    float length = (line[k] - line[k - 1]).magnitude;
                    // A little longer than the piece of road, to close the gap on the outside of a bend.
                    float halfLength = length * 0.5f + overlap;
                    Vector3 forward = (to - from) * (1f / length);
                    var right = new Vector3(forward.z, 0f, -forward.x);
                    mesh.AddBox(centre + Vector3.up * (road - gap - thickness * 0.5f), right * half, Vector3.up * (thickness * 0.5f), forward * halfLength);
                    if (!bridge.IsHigh) continue;
                    foreach (float side in new[] { -1f, 1f })
                    {
                        mesh.AddBox(centre + right * (side * (half - wallWidth * 0.5f)) + Vector3.up * (road + wall * 0.5f), right * (wallWidth * 0.5f), Vector3.up * (wall * 0.5f), forward * halfLength);
                    }
                }

                float total = MapLine.Length(line);
                // An odd number of spans leaves the middle of the river free.
                int spans = Mathf.Max(1, (Mathf.FloorToInt(total / span) - 1) / 2 * 2 + 1);
                for (int k = 1; k < spans; k++)
                {
                    Vector2 spot = MapLine.PointAfter(line, total * k / spans, out Vector2 along);
                    float top = land.SurfaceHeight(spot.x, spot.y) + road - thickness, bottom = land.GroundHeight(spot.x, spot.y) - footing;
                    mesh.AddBox(new Vector3(spot.x, (top + bottom) * 0.5f, spot.y), Level(Right(along)) * (half - 0.15f), Vector3.up * ((top - bottom) * 0.5f), Level(along) * (pier * 0.5f));
                }

                for (float travelled = stoneSpacing * 0.5f; !bridge.IsHigh && travelled < total; travelled += stoneSpacing)
                {
                    Vector2 spot = MapLine.PointAfter(line, travelled, out Vector2 along);
                    foreach (float side in new[] { -1f, 1f })
                    {
                        Vector3 foot = OnLand(spot, land) + Level(Right(along)) * (side * (half - 0.12f));
                        mesh.AddBox(foot + Vector3.up * (road + 0.2f), Level(Right(along)) * 0.09f, Vector3.up * 0.27f, Level(along) * 0.09f);
                    }
                }

                Add($"Road_bridge_{i}", parent, mesh, ArtAssets.Concrete, true);
            }
        }

        /// <summary>
        /// Two plain walls and a slab where a road passes below the railway. The heights show the gap in the bank and the low road,
        /// but not what the underpass looks like.
        /// </summary>
        static void BuildUnderpasses(MapSource map, LandUse land, Transform parent)
        {
            // The walls are thick enough to fill the gap up to where the bank has its full height again, and stand far enough apart for a road that bends between them.
            const float beside = 0.9f, wall = 8f, halfDeck = 3.5f, footing = 0.6f, edgeWidth = 0.3f, edgeHeight = 0.6f;
            for (int i = 0; i < map.underpasses.Length; i++)
            {
                MapSource.Underpass pass = map.underpasses[i];
                Vector2 middle = pass.Middle, road = DirectionAt(MapSource.ToPoints(pass.points), middle), rails = Vector2.zero;
                float nearest = float.MaxValue;
                foreach (MapSource.Railway railway in map.railways)
                {
                    Vector2 along = DirectionAt(MapSource.ToPoints(railway.points), middle, out float distance);
                    if (distance >= nearest) continue;
                    nearest = distance;
                    rails = along;
                }

                float opening = pass.width * 0.5f + beside;
                // The walls are level, the slab follows the rails. A little higher, they reach into it everywhere.
                float roof = land.TrackHeight(middle.x, middle.y) - LandUse.UnderpassRoof + 0.1f, floor = land.SurfaceHeight(middle.x, middle.y) - footing;
                var mesh = new MeshBuffer();
                foreach (float side in new[] { -1f, 1f })
                {
                    Vector3 centre = new Vector3(middle.x, (roof + floor) * 0.5f, middle.y) + Level(Right(road)) * (side * (opening + wall * 0.5f));
                    mesh.AddBox(centre, Level(Right(road)) * (wall * 0.5f), Vector3.up * ((roof - floor) * 0.5f), Level(road) * halfDeck);
                }

                Vector2 end = rails * (opening + wall);
                Vector3 from = OnTrack(middle - end, land), to = OnTrack(middle + end, land), forward = (to - from) * 0.5f, deck = (from + to) * 0.5f;
                mesh.AddBox(deck + Vector3.up * (-0.01f - LandUse.UnderpassRoof * 0.5f), Level(Right(rails)) * halfDeck, Vector3.up * (LandUse.UnderpassRoof * 0.5f), forward);
                foreach (float side in new[] { -1f, 1f })
                {
                    mesh.AddBox(deck + Level(Right(rails)) * (side * (halfDeck - edgeWidth * 0.5f)) + Vector3.up * (edgeHeight * 0.5f - 0.02f), Level(Right(rails)) * (edgeWidth * 0.5f), Vector3.up * (edgeHeight * 0.5f), forward);
                }

                Add($"Road_underpass_{i}", parent, mesh, ArtAssets.Concrete, true);
            }
        }

        /// <summary>Direction of the line where it passes closest to the spot.</summary>
        static Vector2 DirectionAt(List<Vector2> line, Vector2 spot) => DirectionAt(line, spot, out _);

        static Vector2 DirectionAt(List<Vector2> line, Vector2 spot, out float distance)
        {
            distance = float.MaxValue;
            Vector2 direction = Vector2.up;
            for (int i = 1; i < line.Count; i++)
            {
                Vector2 along = line[i] - line[i - 1];
                float away = (spot - line[i - 1] - along * Mathf.Clamp01(Vector2.Dot(spot - line[i - 1], along) / Mathf.Max(0.0001f, along.sqrMagnitude))).magnitude;
                if (away >= distance) continue;
                distance = away;
                direction = along.normalized;
            }

            return direction;
        }

        static Vector2 Right(Vector2 along) => new Vector2(along.y, -along.x);

        static Vector3 Level(Vector2 direction) => new Vector3(direction.x, 0f, direction.y);

        static List<Vector2> Subdivide(List<Vector2> line, float longest)
        {
            var points = new List<Vector2> { line[0] };
            for (int i = 1; i < line.Count; i++)
            {
                int pieces = Mathf.CeilToInt((line[i] - line[i - 1]).magnitude / longest);
                for (int k = 1; k <= pieces; k++) points.Add(Vector2.Lerp(line[i - 1], line[i], (float)k / pieces));
            }

            return points;
        }

        static void BuildRailways(MapSource map, LandUse land, Transform parent)
        {
            for (int i = 0; i < map.railways.Length; i++)
            {
                MapSource.Railway railway = map.railways[i];
                List<Vector2> line = MapSource.ToPoints(railway.points);

                var ballast = new MeshBuffer();
                RibbonMesh.Append(ballast, line, new RibbonMesh.Profile { HalfWidth = 1.7f, Ground = land.TrackHeight, Top = LandUse.BallastTop, Bottom = RoadBottom, Slope = 0.9f, SideStart = -0.11f, SideTexture = 0.11f, TextureLength = 4.8f });
                AddFlat($"Ballast_{i}", parent, ballast, ArtAssets.Ballast, true);

                var steel = new MeshBuffer();
                foreach (float side in new[] { -1f, 1f })
                {
                    RibbonMesh.Append(steel, line, new RibbonMesh.Profile
                    {
                        Offset = side * (railway.gauge * 0.5f + 0.035f), HalfWidth = 0.035f, Ground = land.TrackHeight, Top = LandUse.BallastTop + RailHeight, Bottom = LandUse.BallastTop, TextureLength = 1f
                    });
                }

                AddFlat($"Rails_{i}", parent, steel, ArtAssets.Steel, false);
                if (!railway.electrified) continue;

                var masts = new MeshBuffer();
                AppendOverheadLine(masts, line, map, land);
                Add($"Masts_{i}", parent, masts, ArtAssets.Steel, false);
            }
        }

        /// <summary>
        /// The map says the line is electrified; the mast positions are typical, not surveyed. The wire that feeds the trains hangs level from a second one, which sags between the masts.
        /// </summary>
        static void AppendOverheadLine(MeshBuffer steel, List<Vector2> line, MapSource map, LandUse land)
        {
            const float mastSpacing = 55f, mastOffset = 3f, wireHeight = 6.1f, carrierHeight = 7.1f, leastDistance = 0.3f, radius = 0.014f;
            const int pieces = 6;

            // Where the wires are held, on the ground below them. They begin and end with the map.
            var supports = new List<Vector3> { OnTrack(line[0], land) };
            float length = MapLine.Length(line);
            for (float along = mastSpacing * 0.5f; along < length; along += mastSpacing)
            {
                Vector2 spot = MapLine.PointAfter(line, along, out Vector2 direction);
                Vector3 foot = OnTrack(ClearOfUnderpasses(spot, direction, map), land), right = Level(Right(direction)), forward = Level(direction);
                steel.AddBox(foot + right * mastOffset + Vector3.up * 3.4f, right * 0.12f, Vector3.up * 4.1f, forward * 0.12f);
                steel.AddBox(foot + right * (mastOffset * 0.5f) + Vector3.up * (carrierHeight + 0.04f), right * (mastOffset * 0.5f), Vector3.up * 0.04f, forward * 0.04f);
                steel.AddBox(foot + Vector3.up * (wireHeight + carrierHeight) * 0.5f, right * 0.02f, Vector3.up * (carrierHeight - wireHeight) * 0.5f, forward * 0.02f);
                supports.Add(foot);
            }

            supports.Add(OnTrack(line[line.Count - 1], land));
            for (int i = 1; i < supports.Count; i++)
            {
                Vector3 from = supports[i - 1] + Vector3.up * wireHeight, to = supports[i] + Vector3.up * wireHeight, above = Vector3.up * (carrierHeight - wireHeight);
                Vector3 side = Level(Right(new Vector2(to.x - from.x, to.z - from.z).normalized)), along = Vector3.Cross(side, Vector3.up) * radius;
                const float sag = carrierHeight - wireHeight - leastDistance;
                AppendCable(steel, from, to, radius, 0f, 1);
                AppendCable(steel, from + above, to + above, radius, sag, pieces);
                for (int k = 1; k < pieces; k++)
                {
                    float share = (float)k / pieces;
                    Vector3 low = Vector3.Lerp(from, to, share), high = OnCable(from + above, to + above, sag, share);
                    steel.AddQuad(low - along, high - along, high + along, low + along, new Rect(0f, 0f, 1f, 1f));
                    steel.AddQuad(low + along, high + along, high - along, low - along, new Rect(0f, 0f, 1f, 1f));
                }
            }
        }

        static Vector2 ClearOfUnderpasses(Vector2 mast, Vector2 along, MapSource map)
        {
            const float clearance = 14f;
            foreach (MapSource.Underpass pass in map.underpasses)
            {
                if ((mast - pass.Middle).magnitude < clearance) return pass.Middle + along * (Vector2.Dot(mast - pass.Middle, along) < 0f ? -clearance : clearance);
            }

            return mast;
        }

        static void BuildWater(MapSource map, Transform parent)
        {
            // The sheets of water reach into the banks, which hides their edges.
            const float hiddenRiver = 3.2f, hiddenPond = 1.5f, textureLength = 10f;
            for (int i = 0; i < map.waterways.Length; i++)
            {
                if (!map.waterways[i].HasWater) continue;

                List<Vector2> line = MapSource.ToPoints(map.waterways[i].points);
                List<float> levels = LandUse.WaterLevels(map.waterways[i]);
                var river = new MeshBuffer();
                RibbonMesh.Append(river, line, new RibbonMesh.Profile
                {
                    HalfWidth = map.waterways[i].width * 0.5f + hiddenRiver, TopAlong = travelled => LevelAfter(line, levels, travelled), OnlyTop = true, TextureLength = textureLength
                });
                AddFlat($"Water_river_{i}", parent, river, ArtAssets.RiverWater, false);
            }

            for (int i = 0; i < map.ponds.Length; i++)
            {
                List<Vector2> edge = Polygon.Grow(MapSource.ToPoints(map.ponds[i].points), hiddenPond);
                var pond = new MeshBuffer();
                foreach (Vector2 corner in edge) pond.AddVertex(new Vector3(corner.x, map.ponds[i].level, corner.y), Vector3.up, corner / textureLength);
                pond.Triangles.AddRange(Polygon.Triangulate(edge));
                AddFlat($"Water_pond_{i}", parent, pond, ArtAssets.PondWater, false);
            }
        }

        /// <summary>The value so many metres along a line that has a value at each point.</summary>
        static float LevelAfter(List<Vector2> line, List<float> values, float travelled)
        {
            for (int i = 1; i < line.Count; i++)
            {
                float length = (line[i] - line[i - 1]).magnitude;
                if (travelled <= length) return Mathf.Lerp(values[i - 1], values[i], travelled / length);
                travelled -= length;
            }

            return values[values.Count - 1];
        }

        static void BuildBuildings(House[] houses, Transform parent)
        {
            var chunks = new SortedDictionary<string, (MeshBuffer detailed, MeshBuffer simple)>();
            foreach (House house in houses)
            {
                string key = ChunkName(Polygon.Centre(house.Outline), BuildingChunk);
                if (!chunks.TryGetValue(key, out var chunk))
                {
                    chunk = (new MeshBuffer(), new MeshBuffer());
                    chunks.Add(key, chunk);
                }

                int detailed = chunk.detailed.Vertices.Count, simple = chunk.simple.Vertices.Count;
                BuildingMesh.AppendDetailed(chunk.detailed, house);
                BuildingMesh.AppendSimple(chunk.simple, house);
                chunk.detailed.Raise(detailed, house.Floor);
                chunk.simple.Raise(simple, house.Floor);
            }

            foreach (KeyValuePair<string, (MeshBuffer detailed, MeshBuffer simple)> chunk in chunks)
            {
                Transform group = Group($"Houses_{chunk.Key}", parent);
                MeshRenderer near = AddFlat($"Houses_{chunk.Key}_Near", group, chunk.Value.detailed, ArtAssets.Buildings, false);
                MeshRenderer far = Add($"Houses_{chunk.Key}_Far", group, chunk.Value.simple, ArtAssets.Buildings, true);
                // The simple houses are good enough for the shadows of the detailed ones.
                MeshRenderer shadow = AddMesh($"Houses_{chunk.Key}_Shadow", group, far.gameObject.GetComponent<MeshFilter>().sharedMesh, ArtAssets.Buildings);
                shadow.shadowCastingMode = ShadowCastingMode.ShadowsOnly;

                SetDistances(group.gameObject.AddComponent<LODGroup>(), (140f, new Renderer[] { near, shadow }), (1250f, new Renderer[] { far }));
            }
        }

        /// <summary>
        /// Up to which distance each version is drawn. Unity goes by the height of the group on the screen, so a small group would change much earlier than a large one.
        /// The distances hold for a view of 60 degrees and a LOD bias of 1. With the 0.7 that phones usually have they are shorter by as much.
        /// </summary>
        static void SetDistances(LODGroup group, params (float distance, Renderer[] renderers)[] versions)
        {
            const float mostOfScreen = 0.95f, screenHeight = 1.155f;
            // The size of the group is known only once it has its renderers.
            group.SetLODs(System.Array.ConvertAll(versions, version => new LOD(mostOfScreen / version.distance, version.renderers)));
            group.RecalculateBounds();
            group.SetLODs(System.Array.ConvertAll(versions, version => new LOD(Mathf.Min(mostOfScreen, group.size / (screenHeight * version.distance)), version.renderers)));
        }

        /// <summary>Concrete poles with a thick cable between them and thinner ones to the houses beside them. The map builder has invented their places.</summary>
        static void BuildPowerLines(MapSource map, House[] houses, LandUse land, Transform parent)
        {
            const float height = 7.4f, buried = 1f, half = 0.11f, cableHeight = 7f, cableRadius = 0.024f, farthestHouse = 13f;
            const int housesPerPole = 3;
            Perches.Clear();

            var chunks = new SortedDictionary<string, (MeshBuffer poles, MeshBuffer cables)>();
            List<Vector2> poles = MapSource.ToPoints(map.poles);
            foreach (Vector2 pole in poles)
            {
                Vector3 foot = OnGround(pole, land);
                Perches.Add(foot + Vector3.up * height);
                ChunkAt(pole).poles.AddBox(foot + Vector3.up * ((height - buried) * 0.5f), Vector3.right * half, Vector3.up * ((height + buried) * 0.5f), Vector3.forward * half);

                House[] around = System.Array.FindAll(houses, house => (Polygon.Nearest(house.Outline, pole) - pole).sqrMagnitude < farthestHouse * farthestHouse);
                var near = new List<(float distance, Vector3 end)>();
                foreach (House house in around)
                {
                    Vector2 wall = Polygon.Nearest(house.Outline, pole);
                    float distance = (wall - pole).magnitude, end = CableEnd(house, wall, foot.y + cableHeight);
                    if (end > foot.y + cableHeight - 0.5f || System.Array.Exists(around, other => other != house && IsBetween(other, pole, wall))) continue;
                    near.Add((distance, new Vector3(wall.x, end, wall.y)));
                }

                near.Sort((a, b) => a.distance.CompareTo(b.distance));
                for (int i = 0; i < near.Count && i < housesPerPole; i++) AppendCable(ChunkAt(pole).cables, foot + Vector3.up * cableHeight, near[i].end, 0.011f, 0.25f, 3);
            }

            for (int i = 0; i + 1 < map.wires.Length; i += 2)
            {
                Vector2 pole = poles[map.wires[i]], next = poles[map.wires[i + 1]];
                Vector3 from = OnGround(pole, land) + Vector3.up * cableHeight, to = OnGround(next, land) + Vector3.up * cableHeight;
                float sag = (next - pole).magnitude * 0.018f;
                if (System.Array.Exists(houses, house => IsInTheWay(house, from, to, sag))) continue;
                AppendCable(ChunkAt(pole).cables, from, to, cableRadius, sag, 5);
                foreach (float share in new[] { 0.22f, 0.3f, 0.41f, 0.48f, 0.61f, 0.73f }) Perches.Add(OnCable(from, to, sag, share) + Vector3.up * cableRadius);
            }

            foreach (KeyValuePair<string, (MeshBuffer poles, MeshBuffer cables)> chunk in chunks)
            {
                if (!chunk.Value.poles.IsEmpty) Add($"Poles_{chunk.Key}", parent, chunk.Value.poles, ArtAssets.Concrete, true);
                if (chunk.Value.cables.IsEmpty) continue;

                // Too thin to be seen from far away.
                MeshRenderer cables = AddFlat($"Cables_{chunk.Key}", parent, chunk.Value.cables, ArtAssets.Cable, false);
                SetDistances(cables.gameObject.AddComponent<LODGroup>(), (260f, new Renderer[] { cables }));
            }

            // The map builder keeps the wires away from high houses, but a low one may stand higher than the poles.
            bool IsInTheWay(House house, Vector3 from, Vector3 to, float sag)
            {
                const float room = 0.3f;
                for (float share = 0f; share <= 1f; share += 0.02f)
                {
                    Vector3 spot = OnCable(from, to, sag, share);
                    if (spot.y < house.Floor + house.Top + room && Polygon.Contains(house.Outline, new Vector2(spot.x, spot.z))) return true;
                }

                return false;
            }

            // On top of the roof above this wall, so that the cable does not run through the eaves. If that is nearly as high as the pole, then under the edge of the flat roof.
            float CableEnd(House house, Vector2 wall, float start)
            {
                if (house.Roof != House.RoofKind.Flat) return house.Floor + house.RoofHeight(wall) + 0.15f;
                float top = house.Floor + house.WallHeight + house.Parapet + 0.03f;
                return top < start - 1f ? top : house.Floor + house.WallHeight - 0.5f;
            }

            // Houses that touch share a wall, so only the way there counts.
            bool IsBetween(House house, Vector2 from, Vector2 to)
            {
                for (float share = 0.05f; share < 0.96f; share += 0.02f)
                {
                    if (Polygon.Contains(house.Outline, Vector2.Lerp(from, to, share))) return true;
                }

                return false;
            }

            (MeshBuffer poles, MeshBuffer cables) ChunkAt(Vector2 spot)
            {
                string key = ChunkName(spot, LargeChunk);
                if (!chunks.TryGetValue(key, out var chunk)) chunks.Add(key, chunk = (new MeshBuffer(), new MeshBuffer()));
                return chunk;
            }
        }

        /// <summary>A three-sided cable that hangs down by "sag" metres in the middle.</summary>
        static void AppendCable(MeshBuffer mesh, Vector3 from, Vector3 to, float radius, float sag, int pieces)
        {
            Vector3 right = Level(Right(new Vector2(to.x - from.x, to.z - from.z).normalized));
            for (int i = 0; i < pieces; i++)
            {
                Vector3 a = OnCable(from, to, sag, (float)i / pieces), b = OnCable(from, to, sag, (float)(i + 1) / pieces);
                for (int side = 0; side < 3; side++) mesh.AddQuad(a + Around(side + 1), a + Around(side), b + Around(side), b + Around(side + 1), new Rect(0f, 0f, 1f, 1f));
            }

            Vector3 Around(int corner)
            {
                float angle = corner * 2f * Mathf.PI / 3f;
                return (right * Mathf.Sin(angle) + Vector3.up * Mathf.Cos(angle)) * radius;
            }
        }

        static Vector3 OnCable(Vector3 from, Vector3 to, float sag, float share) => from + (to - from) * share + Vector3.down * (sag * 4f * share * (1f - share));

        const float TreePlatformHeight = 0.45f;

        /// <summary>Round platforms with a whitewashed rim, as around many big village trees of the region. The trees are real, the platforms are invented.</summary>
        static void BuildTreePlatforms(MapSource map, LandUse land, Transform parent)
        {
            const float buried = 1f, washedTrunk = 0.9f, bark = 1.12f;
            var mesh = new MeshBuffer();
            Rect white = BuildingAtlas.Quarter(AtlasExtra.StoneAndEarth, 0, 1), earth = BuildingAtlas.Quarter(AtlasExtra.StoneAndEarth, 1, 1);
            foreach (MapSource.TreePlatform platform in map.treePlatforms)
            {
                List<Vector2> rim = TreePlatformRim(platform);
                float top = TreePlatformTop(platform, land);
                for (int i = 0; i < rim.Count; i++) BuildingMesh.AppendPanel(mesh, rim[i], rim[(i + 1) % rim.Count], top - TreePlatformHeight - buried, top, BuildingAtlas.Part(white, 0f, 0f, Mathf.Min(1.4f, (rim[1] - rim[0]).magnitude), 1.4f));

                int first = mesh.Vertices.Count;
                foreach (Vector2 corner in rim)
                {
                    Vector2 inside = (corner - new Vector2(platform.x, platform.z)) / platform.radius * 0.5f;
                    mesh.AddVertex(new Vector3(corner.x, top, corner.y), Vector3.up, earth.center + new Vector2(inside.x * earth.width, inside.y * earth.height));
                }

                foreach (int index in Polygon.Triangulate(rim)) mesh.Triangles.Add(first + index);

                List<Vector2> trunk = Circle(new Vector2(platform.x, platform.z), platform.trunk * bark, 8);
                for (int i = 0; i < trunk.Count; i++) BuildingMesh.AppendPanel(mesh, trunk[i], trunk[(i + 1) % trunk.Count], top - 0.1f, top + washedTrunk, BuildingAtlas.Part(white, 0f, 0f, (trunk[1] - trunk[0]).magnitude, washedTrunk + 0.1f));
            }

            if (!mesh.IsEmpty) Add("TreePlatforms", parent, mesh, ArtAssets.Buildings, true);
        }

        public static List<Vector2> TreePlatformRim(MapSource.TreePlatform platform) => Circle(new Vector2(platform.x, platform.z), platform.radius, 12);

        /// <summary>Level, and high enough on the side where the land is highest.</summary>
        public static float TreePlatformTop(MapSource.TreePlatform platform, LandUse land)
        {
            float highest = float.MinValue;
            foreach (Vector2 corner in TreePlatformRim(platform)) highest = Mathf.Max(highest, land.GroundHeight(corner.x, corner.y));
            return highest + TreePlatformHeight;
        }

        /// <summary>Clockwise on the map.</summary>
        static List<Vector2> Circle(Vector2 centre, float radius, int corners)
        {
            var points = new List<Vector2>();
            for (int i = 0; i < corners; i++) points.Add(centre + new Vector2(Mathf.Sin(i * 2f * Mathf.PI / corners), Mathf.Cos(i * 2f * Mathf.PI / corners)) * radius);
            return points;
        }

        /// <summary>A temple at its place in the village.</summary>
        public sealed class PlacedTemple
        {
            public TempleMesh Mesh;
            public Vector3 Place;
            /// <summary>Where the front looks, in degrees clockwise from north.</summary>
            public float Heading;

            public Vector3 ToMap(Vector3 local) => Place + Turn(local);

            public Vector3 Turn(Vector3 direction)
            {
                float angle = Heading * Mathf.Deg2Rad, sin = Mathf.Sin(angle), cos = Mathf.Cos(angle);
                return new Vector3(direction.x * cos + direction.z * sin, direction.y, direction.z * cos - direction.x * sin);
            }
        }

        /// <summary>The temples of the last map that was built.</summary>
        public static readonly List<PlacedTemple> Temples = new List<PlacedTemple>();

        /// <summary>Invented temples, because no open map shows the real ones. The small ones stand on the platforms around the trees.</summary>
        static void BuildTemples(MapSource map, LandUse land, Transform parent)
        {
            Temples.Clear();
            var atlas = new TempleAtlas();
            for (int i = 0; i < map.temples.Length; i++)
            {
                MapSource.Temple temple = map.temples[i];
                var placed = new PlacedTemple { Place = new Vector3(temple.x, 0f, temple.z), Heading = temple.heading };
                if (temple.kind == TempleMesh.Wayside)
                {
                    MapSource.TreePlatform platform = System.Array.Find(map.treePlatforms, candidate => (new Vector2(candidate.x, candidate.z) - new Vector2(temple.x, temple.z)).magnitude < candidate.radius);
                    placed.Place.y = platform != null ? TreePlatformTop(platform, land) : land.GroundHeight(temple.x, temple.z);
                    placed.Mesh = new TempleMesh(atlas, temple.kind, 0f, 0f, temple.heading);
                }
                else
                {
                    const float spacing = 0.7f, beforeStairs = 1.2f;
                    Vector2 half = TempleMesh.Size(temple.kind) * 0.5f;
                    float highest = float.MinValue, lowest = float.MaxValue;
                    for (float x = -half.x; x < half.x + spacing; x += spacing)
                    {
                        for (float z = -half.y; z < half.y + spacing; z += spacing)
                        {
                            float ground = GroundAt(Mathf.Min(x, half.x), Mathf.Min(z, half.y));
                            highest = Mathf.Max(highest, ground);
                            lowest = Mathf.Min(lowest, ground);
                        }
                    }

                    placed.Place.y = highest + TempleMesh.FloorHeight;
                    placed.Mesh = new TempleMesh(atlas, temple.kind, placed.Place.y - GroundAt(0f, half.y + beforeStairs), placed.Place.y - lowest, temple.heading);

                    float GroundAt(float x, float z)
                    {
                        Vector3 spot = placed.ToMap(new Vector3(x, 0f, z));
                        return land.SurfaceHeight(spot.x, spot.z);
                    }
                }

                Transform place = Group($"Temple_{temple.kind}_{i}", parent);
                place.localPosition = placed.Place;
                place.localRotation = Quaternion.Euler(0f, temple.heading, 0f);
                Add($"Temple_{i}", place, placed.Mesh.Painted, ArtAssets.Temple, true);
                Add($"Temple_flag_{i}", place, placed.Mesh.Flag, ArtAssets.Flag, false);
                if (!placed.Mesh.Leaves.IsEmpty) Add($"Temple_leaves_{i}", place, placed.Mesh.Leaves, ArtAssets.Foliage, false);
                foreach (Vector3 perch in placed.Mesh.Perches) Perches.Add(placed.ToMap(perch));
                Temples.Add(placed);
            }
        }

        /// <summary>Trees at their mapped places, with their measured height and crown. The terrain draws them and stops the player at their trunks.</summary>
        static void PlantTrees(MapSource map, Terrain terrain)
        {
            TerrainData data = terrain.terrainData;
            data.treePrototypes = System.Array.ConvertAll(TreeMesh.Shapes, shape => new TreePrototype { prefab = BuildTree(shape) });
            data.RefreshPrototypes();

            // Which way a tree is turned is invented.
            var random = new System.Random(465001);
            var trees = new TreeInstance[map.trees.Length / 4];
            for (int i = 0; i < trees.Length; i++)
            {
                float height = map.trees[i * 4 + 2], crownRadius = map.trees[i * 4 + 3];
                trees[i] = new TreeInstance
                {
                    // As a share of the terrain's size. The height is set by the terrain.
                    position = new Vector3((map.trees[i * 4] - map.Bounds.xMin) / map.Bounds.width, 0f, (map.trees[i * 4 + 1] - map.Bounds.yMin) / map.Bounds.height),
                    prototypeIndex = System.Array.IndexOf(TreeMesh.Shapes, TreeMesh.ShapeFor(height, crownRadius)),
                    widthScale = crownRadius,
                    heightScale = height,
                    rotation = 2f * Mathf.PI * (float)random.NextDouble(),
                    color = Color.white,
                    lightmapColor = Color.white
                };
            }

            data.SetTreeInstances(trees, true);
            terrain.treeDistance = 900f;
        }

        static GameObject BuildTree(TreeMesh.Shape shape)
        {
            var root = new GameObject($"Tree_{shape.Name}");
            var near = new MeshBuffer();
            TreeMesh.AppendNear(near, shape);
            MeshRenderer close = Add($"Tree_{shape.Name}_Near", root.transform, near, ArtAssets.Foliage, false);
            var far = new MeshBuffer();
            TreeMesh.AppendFar(far, shape);
            MeshRenderer distant = Add($"Tree_{shape.Name}_Far", root.transform, far, ArtAssets.Foliage, false);
            distant.shadowCastingMode = ShadowCastingMode.Off;

            var levels = root.AddComponent<LODGroup>();
            levels.SetLODs(new[] { new LOD(0.1f, new Renderer[] { close }), new LOD(0.004f, new Renderer[] { distant }) });
            levels.RecalculateBounds();

            var trunk = root.AddComponent<CapsuleCollider>();
            trunk.radius = TreeMesh.TrunkRadius;
            trunk.height = TrunkTop;
            trunk.center = Vector3.up * (TrunkTop * 0.5f);
            return EditorAssets.SaveAsPrefab(root, $"{TreeFolder}/Tree_{shape.Name}.prefab");
        }

        /// <summary>Birds call from the trees, dogs bark between the houses, and bells ring in the temples. A small shrine has no bell.</summary>
        static void AddSoundSpots(MapSource map, House[] houses, GameObject root)
        {
            var trees = new Vector2[map.trees.Length / 4];
            for (int i = 0; i < trees.Length; i++) trees[i] = new Vector2(map.trees[i * 4], map.trees[i * 4 + 1]);
            MapSource.Temple[] temples = System.Array.FindAll(map.temples, temple => temple.kind != TempleMesh.Wayside);
            root.AddComponent<SoundSpots>().SetUp(trees, System.Array.ConvertAll(houses, house => Polygon.Centre(house.Outline)), System.Array.ConvertAll(temples, temple => new Vector2(temple.x, temple.z)));
        }

        static void BuildLandmarks(MapSource map, LandUse land, Transform parent)
        {
            foreach (MapSource.Landmark landmark in map.landmarks)
            {
                Transform place = Group(landmark.id, parent);
                place.localPosition = OnLand(new Vector2(landmark.x, landmark.z), land);
                place.localRotation = Quaternion.Euler(0f, landmark.headingDegrees, 0f);
                if (landmark.id == MapManager.BusStopId) BuildBusShelter(place);
            }
        }

        /// <summary>Generic roadside shelter, open towards local +Z. Not a model of the real one.</summary>
        static void BuildBusShelter(Transform parent)
        {
            const float halfWidth = 2.4f, halfDepth = 0.95f, height = 2.6f;
            var concrete = new MeshBuffer();
            foreach (float x in new[] { -halfWidth + 0.15f, halfWidth - 0.15f })
            {
                foreach (float z in new[] { -halfDepth + 0.15f, halfDepth - 0.15f }) AddBox(concrete, new Vector3(x, height * 0.5f, z), new Vector3(0.22f, height, 0.22f));
            }

            AddBox(concrete, new Vector3(0f, 0.06f, 0f), new Vector3(halfWidth * 2f + 0.3f, 0.16f, halfDepth * 2f + 0.3f));
            AddBox(concrete, new Vector3(0f, height + 0.07f, 0.1f), new Vector3(halfWidth * 2f + 0.6f, 0.14f, halfDepth * 2f + 0.8f));
            AddBox(concrete, new Vector3(0f, 0.75f, -halfDepth + 0.1f), new Vector3(halfWidth * 2f - 0.3f, 1.3f, 0.12f));
            AddBox(concrete, new Vector3(0f, 0.5f, -halfDepth + 0.45f), new Vector3(halfWidth * 2f - 0.9f, 0.1f, 0.45f));
            Add("Shelter", parent, concrete, ArtAssets.Concrete, true);

            const float signHalfWidth = 1.5f, signBottom = height + 0.14f, signTop = signBottom + 0.75f, signFront = halfDepth + 0.45f;
            var sign = new MeshBuffer();
            sign.AddQuad(
                new Vector3(signHalfWidth, signBottom, signFront), new Vector3(signHalfWidth, signTop, signFront),
                new Vector3(-signHalfWidth, signTop, signFront), new Vector3(-signHalfWidth, signBottom, signFront), new Rect(0f, 0f, 1f, 1f));
            Add("Sign", parent, sign, ArtAssets.BusStopSign, false);

            var board = new MeshBuffer();
            AddBox(board, new Vector3(0f, (signBottom + signTop) * 0.5f, signFront - 0.035f), new Vector3(signHalfWidth * 2f + 0.06f, signTop - signBottom + 0.06f, 0.05f));
            Add("SignBoard", parent, board, ArtAssets.Steel, false);
        }

        static void AddBox(MeshBuffer mesh, Vector3 centre, Vector3 size) =>
            mesh.AddBox(centre, Vector3.right * (size.x * 0.5f), Vector3.up * (size.y * 0.5f), Vector3.forward * (size.z * 0.5f));

        /// <summary>Invisible walls that keep the player on the map.</summary>
        static void BuildEdges(Rect bounds, Transform parent)
        {
            const float inset = 6f, thickness = 4f, height = 60f;
            AddWall(new Vector3(bounds.xMin + inset, 0f, bounds.center.y), new Vector3(thickness, height, bounds.height));
            AddWall(new Vector3(bounds.xMax - inset, 0f, bounds.center.y), new Vector3(thickness, height, bounds.height));
            AddWall(new Vector3(bounds.center.x, 0f, bounds.yMin + inset), new Vector3(bounds.width, height, thickness));
            AddWall(new Vector3(bounds.center.x, 0f, bounds.yMax - inset), new Vector3(bounds.width, height, thickness));

            void AddWall(Vector3 centre, Vector3 size)
            {
                var wall = parent.gameObject.AddComponent<BoxCollider>();
                wall.center = centre;
                wall.size = size;
            }
        }

        static void UpdateDefinition(MapSource map)
        {
            var definition = EditorAssets.LoadOrCreate<MapDefinition>(DefinitionPath);
            definition.villageName = map.name;
            definition.originLatitude = map.originLat;
            definition.originLongitude = map.originLon;
            definition.bounds = map.Bounds;
            definition.attribution = map.attribution;
            definition.landmarks.Clear();
            foreach (MapSource.Landmark landmark in map.landmarks)
            {
                definition.landmarks.Add(new MapLandmark
                {
                    id = landmark.id,
                    label = landmark.label,
                    position = new Vector2(landmark.x, landmark.z),
                    headingDegrees = landmark.headingDegrees,
                    accuracy = landmark.accuracy,
                    verified = landmark.verified,
                    note = landmark.note
                });
            }

            EditorUtility.SetDirty(definition);
        }

        static Vector3 OnLand(Vector2 point, LandUse land) => new Vector3(point.x, land.SurfaceHeight(point.x, point.y), point.y);

        static Vector3 OnGround(Vector2 point, LandUse land) => new Vector3(point.x, land.GroundHeight(point.x, point.y), point.y);

        static Vector3 OnTrack(Vector2 point, LandUse land) => new Vector3(point.x, land.TrackHeight(point.x, point.y), point.y);

        public static Transform Group(string name, Transform parent)
        {
            var group = new GameObject(name);
            group.transform.SetParent(parent, false);
            return group.transform;
        }

        public static MeshRenderer Add(string name, Transform parent, MeshBuffer buffer, Material material, bool solid)
        {
            Mesh mesh = SaveMesh(name, buffer);
            MeshRenderer renderer = AddMesh(name, parent, mesh, material);
            if (solid) renderer.gameObject.AddComponent<MeshCollider>().sharedMesh = mesh;
            return renderer;
        }

        /// <summary>For things that lie on the ground or are too thin for a shadow.</summary>
        public static MeshRenderer AddFlat(string name, Transform parent, MeshBuffer buffer, Material material, bool solid)
        {
            MeshRenderer renderer = Add(name, parent, buffer, material, solid);
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            return renderer;
        }

        static MeshRenderer AddMesh(string name, Transform parent, Mesh mesh, Material material)
        {
            var item = new GameObject(name);
            item.transform.SetParent(parent, false);
            item.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = item.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            GameObjectUtility.SetStaticEditorFlags(item, StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic);
            return renderer;
        }

        /// <summary>All generated meshes live inside one asset file.</summary>
        static Mesh SaveMesh(string name, MeshBuffer buffer)
        {
            var mesh = new Mesh { name = name };
            if (buffer.Vertices.Count > ushort.MaxValue) mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(buffer.Vertices);
            mesh.SetNormals(buffer.Normals);
            mesh.SetUVs(0, buffer.Uvs);
            mesh.SetTriangles(buffer.Triangles, 0);
            mesh.RecalculateBounds();

            if (EditorAssets.Exists(MeshPath)) AssetDatabase.AddObjectToAsset(mesh, MeshPath);
            else AssetDatabase.CreateAsset(mesh, MeshPath);
            return mesh;
        }

        static string ChunkName(Vector2 point, float size) => $"{Mathf.FloorToInt(point.x / size)}_{Mathf.FloorToInt(point.y / size)}";
    }
}
