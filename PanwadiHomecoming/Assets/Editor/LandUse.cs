using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// Height and look of the ground at each spot. Heights, fields, river and pond come from the map data.
    /// How roads, banks, underpasses and river bed are cut into the land is worked out here, because the height data only has a point every 15 m.
    /// </summary>
    sealed class LandUse
    {
        /// <summary>Depth of the water in the river, metres. More of it would climb up the flat banks: the water should be about 5 m wide.</summary>
        public const float RiverDepth = 0.2f;
        // How high the top of each kind of way lies above the surface, metres.
        public const float HighwayTop = 0.22f;
        public const float VillageRoadTop = 0.08f;
        public const float BallastTop = 0.55f;
        /// <summary>Thickness of the slab that carries the railway over a road, and room below it. Both are typical, not measured.</summary>
        public const float UnderpassRoof = 0.5f;
        public const float UnderpassHeight = 3f;

        const int Resolution = 1025;
        /// <summary>Points of the ground cover along each side. Unity shows the first and the last one right on the edges of the land.</summary>
        public const int CoverResolution = 1024;

        // The height data only shows the floor of the valley next to the water.
        const float RiverCut = 0.65f;
        const float StreamCut = 0.6f;
        // How far the bank reaches beyond the water. See riverBank in build-map.mjs.
        const float RiverBank = 4.5f;
        // Roads keep their height where a house stands close to them. Its foundation makes up for the difference.
        const float WayImportance = 300f;
        // So far from the middle of the track the land is still part of the railway's bank.
        const float RailwayBank = 12f;

        readonly HeightGrid surface;
        readonly HeightGrid tracks;
        readonly HeightGrid ground;
        readonly InfluenceGrid bare;
        readonly InfluenceGrid rough;
        readonly MapSource.Field[,] fields = new MapSource.Field[CoverResolution, CoverResolution];
        readonly Rect bounds;

        public LandUse(MapSource map)
        {
            bounds = map.Bounds;
            surface = new HeightGrid(Resolution, bounds, map.ground.heights, map.ground.size);
            surface.Level(map.waterways.Select(water => Bed(water, 0f, water.width * 0.5f + 3.5f, water.width * 0.5f + 9f)));
            surface.Level(map.waterways.Where(water => !water.HasWater).Select(stream => Bed(stream, StreamCut, 0.4f, stream.width * 0.5f + RiverBank)));

            // Highway and railway lie on banks. The other roads climb up to them.
            surface.Level(Banks(map, 6.5f));
            surface.Level(map.roads.Where(road => road.IsLane).SelectMany(lane => InTheOpen(MapSource.ToPoints(lane.points), map).Select(line => Follow(line, lane.width, 1f, 5f, 8f))));
            // From the least to the most important: where two meet, the later one keeps its height.
            foreach (IGrouping<float, MapSource.Road> roads in map.roads.Where(road => !road.IsLane && !road.IsHighway).GroupBy(road => road.width).OrderBy(group => group.Key))
            {
                surface.Level(Joined(roads.Select(road => road.points)).SelectMany(road => InTheOpen(road, map)).Select(road => Causeway(Follow(road, roads.Key, 1.5f, 9f, 10f), map, roads.Key > 3f ? 1f : 0.6f)));
            }

            surface.Level(Banks(map, 2.5f));

            // Now all together: level across each road, and a level plot for each house at the height of its door. The second round evens out what is left where they meet.
            for (int round = 0; round < 2; round++)
            {
                surface.Level(map.roads.SelectMany(road => InTheOpen(MapSource.ToPoints(road.points), map).Select(line => Follow(line, road.width, 0.8f, 4f, 0f, WayImportance)))
                    .Concat(map.railways.Select(rail => Follow(MapSource.ToPoints(rail.points), 0f, 2.8f, 8f, 0f, WayImportance)))
                    .Concat(map.buildings.Select(Plot))
                    .Concat(map.landmarks.Where(landmark => landmark.id == MapManager.BusStopId).Select(stop => Platform(stop, map))).ToList());
            }

            tracks = new HeightGrid(surface);
            surface.Level(map.underpasses.Select(Dip).ToList());

            ground = new HeightGrid(surface);
            var covered = new InfluenceGrid(Resolution, bounds);
            foreach (MapSource.Road road in map.roads) covered.StampLine(MapSource.ToPoints(road.points), road.width * 0.5f - 0.3f, road.width * 0.5f + 1.2f);
            ground.Sink(covered, 0.09f);
            ground.Level(map.bridges.Where(bridge => bridge.IsHigh).SelectMany(bridge => Openings(bridge, map)));
            ground.Level(map.waterways.Where(water => water.HasWater).Select(river => Bed(river, RiverCut, 0.5f, river.width * 0.5f + RiverBank)));
            foreach (MapSource.Pond pond in map.ponds) ground.Flood(MapSource.ToPoints(pond.points), pond.level);

            bare = new InfluenceGrid(CoverResolution, bounds);
            rough = new InfluenceGrid(CoverResolution, bounds);
            StampCover(map);
            foreach (MapSource.Field field in map.fields) Sow(field);
        }

        /// <summary>The ground itself, with river bed and pond, and a little lower under roads so that it never shows through them.</summary>
        public float GroundHeight(float x, float y) => ground.Sample(x, y);

        /// <summary>What roads, bridges and houses stand on.</summary>
        public float SurfaceHeight(float x, float y) => surface.Sample(x, y);

        /// <summary>What the rails lie on. Differs from the surface only where a road passes below.</summary>
        public float TrackHeight(float x, float y) => tracks.Sample(x, y);

        /// <summary>Height of the water next to each point of a river.</summary>
        public static List<float> WaterLevels(MapSource.Waterway river) => river.bed.Select(bed => bed - RiverCut + RiverDepth).ToList();

        /// <summary>Share of each ground texture: crop, ploughed soil, village dirt, scrub. Adds up to 1.</summary>
        public Vector4 GroundCover(float x, float y)
        {
            float dirt = bare.Sample(x, y), border = rough.Sample(x, y);
            Vector4 cover = Open(x, y) * (1f - border) + new Vector4(0f, 0f, 0f, border);
            return cover * (1f - dirt) + new Vector4(0f, 0f, dirt, 0f);
        }

        /// <summary>Ground cover without paths, houses and shores.</summary>
        Vector4 Open(float x, float y)
        {
            int column = Mathf.Clamp(Mathf.RoundToInt((x - bounds.xMin) / bounds.width * (CoverResolution - 1)), 0, CoverResolution - 1);
            int row = Mathf.Clamp(Mathf.RoundToInt((y - bounds.yMin) / bounds.height * (CoverResolution - 1)), 0, CoverResolution - 1);
            MapSource.Field field = fields[row, column];
            if (field == null)
            {
                // Land that nobody farms: dry grass with bare patches. The pattern is invented.
                float patch = 0.7f * Mathf.InverseLerp(0.4f, 0.75f, Mathf.PerlinNoise(x / 19f + 300f, y / 19f + 300f));
                return new Vector4(0f, 0f, patch, 1f - patch);
            }

            switch (field.use)
            {
                case "crop": return new Vector4(field.green, 1f - field.green, 0f, 0f);
                case "bare": return new Vector4(0f, 0f, 1f, 0f);
                default: return new Vector4(0f, 0f, 0f, 1f);
            }
        }

        void StampCover(MapSource map)
        {
            foreach (MapSource.Building building in map.buildings) bare.StampLine(MapSource.ToPoints(building.points), 4f, 13f, true);
            foreach (MapSource.Road road in map.roads) bare.StampLine(MapSource.ToPoints(road.points), road.width * 0.5f + 0.5f, road.width * 0.5f + 3f);
            foreach (MapSource.Landmark landmark in map.landmarks)
            {
                if (landmark.id == MapManager.BusStopId) bare.Stamp(new Vector2(landmark.x, landmark.z), 6f, 10f);
            }

            foreach (MapSource.Railway railway in map.railways) rough.StampLine(MapSource.ToPoints(railway.points), 4f, 10f);
            foreach (MapSource.Waterway water in map.waterways)
            {
                float half = water.width * 0.5f;
                rough.StampLine(MapSource.ToPoints(water.points), half + 4f, half + 14f);
                bare.StampLine(MapSource.ToPoints(water.points), half, half + 2.5f);
            }

            // A strip of grass on the bank between two fields.
            foreach (MapSource.Field field in map.fields) rough.StampLine(MapSource.ToPoints(field.points), 0.4f, 2f, true);
            foreach (MapSource.Pond pond in map.ponds) bare.StampLine(MapSource.ToPoints(pond.points), 5f, 12f, true);
        }

        /// <summary>Remembers which field each point of the ground cover belongs to.</summary>
        void Sow(MapSource.Field field)
        {
            List<Vector2> outline = MapSource.ToPoints(field.points);
            Vector2 min = outline[0], max = outline[0];
            foreach (Vector2 corner in outline)
            {
                min = Vector2.Min(min, corner);
                max = Vector2.Max(max, corner);
            }

            float spacing = bounds.width / (CoverResolution - 1);
            int left = Mathf.Max(0, Mathf.CeilToInt((min.x - bounds.xMin) / spacing)), right = Mathf.Min(CoverResolution - 1, Mathf.FloorToInt((max.x - bounds.xMin) / spacing));
            int bottom = Mathf.Max(0, Mathf.CeilToInt((min.y - bounds.yMin) / spacing)), top = Mathf.Min(CoverResolution - 1, Mathf.FloorToInt((max.y - bounds.yMin) / spacing));
            for (int row = bottom; row <= top; row++)
            {
                for (int column = left; column <= right; column++)
                {
                    var spot = new Vector2(bounds.xMin + column * spacing, bounds.yMin + row * spacing);
                    if (Polygon.Contains(outline, spot)) fields[row, column] = field;
                }
            }
        }

        /// <summary>Joins pieces that share an end, so that a road keeps its slope where the data changes from one piece to the next.</summary>
        static List<List<Vector2>> Joined(IEnumerable<float[]> pieces)
        {
            List<List<Vector2>> lines = pieces.Select(MapSource.ToPoints).ToList();
            for (int i = 0; i < lines.Count; i++)
            {
                for (int k = i + 1; k < lines.Count; k++)
                {
                    List<Vector2> joined = Join(lines[i], lines[k]) ?? Join(lines[k], lines[i]) ?? Join(Enumerable.Reverse(lines[i]).ToList(), lines[k]);
                    if (joined == null) continue;
                    lines[i] = joined;
                    lines.RemoveAt(k);
                    // The longer line has a new end.
                    k = i;
                }
            }

            return lines;
        }

        /// <summary>The second line behind the first one, or null if they do not go on from each other.</summary>
        static List<Vector2> Join(List<Vector2> first, List<Vector2> second)
        {
            const float straight = 0.8f;
            Vector2 end = first[first.Count - 1];
            if ((second[second.Count - 1] - end).sqrMagnitude < 0.01f) second = Enumerable.Reverse(second).ToList();
            if ((second[0] - end).sqrMagnitude >= 0.01f) return null;

            Vector2 before = (end - first[first.Count - 2]).normalized, after = (second[1] - second[0]).normalized;
            return Vector2.Dot(before, after) > straight ? first.Concat(second.Skip(1)).ToList() : null;
        }

        HeightGrid.Strip Follow(List<Vector2> line, float width, float shoulder, float reach, float smoothing, float importance = 1f) =>
            surface.Follow(line, width * 0.5f + shoulder, width * 0.5f + reach, smoothing, importance);

        HeightGrid.Strip Plot(MapSource.Building building)
        {
            Vector2 door = building.FrontDoor;
            return Area(MapSource.ToPoints(building.points), surface.Sample(door.x, door.y), 1f, 5.5f);
        }

        static HeightGrid.Strip Area(List<Vector2> outline, float height, float inner, float outer) =>
            new HeightGrid.Strip { Points = outline, Heights = outline.ConvertAll(_ => height), Inner = inner, Outer = outer, IsArea = true };

        static HeightGrid.Strip Bed(MapSource.Waterway water, float cut, float inner, float outer) =>
            new HeightGrid.Strip { Points = MapSource.ToPoints(water.points), Heights = water.bed.Select(bed => bed - cut).ToList(), Inner = inner, Outer = outer };

        /// <summary>The banks of highway and railway, with their measured heights and sides that reach out so many metres.</summary>
        static IEnumerable<HeightGrid.Strip> Banks(MapSource map, float sides)
        {
            const float railwayHalf = 3.4f, shoulder = 2.2f;
            return map.railways.Select(rail => Bank(rail.points, rail.heights, BallastTop, railwayHalf, sides))
                .Concat(map.roads.Where(road => road.IsHighway).Select(road => Bank(road.points, road.heights, HighwayTop, road.width * 0.5f + shoulder, sides)));
        }

        static HeightGrid.Strip Bank(float[] points, float[] heights, float top, float half, float sides) =>
            new HeightGrid.Strip { Points = MapSource.ToPoints(points), Heights = heights.Select(height => height - top).ToList(), Inner = half, Outer = half + sides };

        /// <summary>The line without the parts that pass below the railway, where the land is the railway's.</summary>
        static IEnumerable<List<Vector2>> InTheOpen(List<Vector2> line, MapSource map)
        {
            const float step = 2f;
            List<Vector2> middles = map.underpasses.Select(pass => pass.Middle).Where(middle => DistanceTo(line, middle) < RailwayBank).ToList();
            if (middles.Count == 0)
            {
                yield return line;
                yield break;
            }

            var part = new List<Vector2>();
            for (int i = 0; i < line.Count; i++)
            {
                int pieces = i == 0 ? 1 : Mathf.CeilToInt((line[i] - line[i - 1]).magnitude / step);
                for (int k = 1; k <= pieces; k++)
                {
                    Vector2 point = i == 0 ? line[0] : Vector2.Lerp(line[i - 1], line[i], (float)k / pieces);
                    if (middles.TrueForAll(middle => (point - middle).magnitude > RailwayBank))
                    {
                        part.Add(point);
                        continue;
                    }

                    if (part.Count > 1) yield return part;
                    part = new List<Vector2>();
                }
            }

            if (part.Count > 1) yield return part;
        }

        static float DistanceTo(List<Vector2> line, Vector2 spot) => (Closest(line, spot) - spot).magnitude;

        /// <summary>The point of the line that is closest to the spot.</summary>
        static Vector2 Closest(List<Vector2> line, Vector2 spot)
        {
            Vector2 closest = line[0];
            for (int i = 1; i < line.Count; i++)
            {
                Vector2 along = line[i] - line[i - 1];
                Vector2 point = line[i - 1] + along * Mathf.Clamp01(Vector2.Dot(spot - line[i - 1], along) / Mathf.Max(0.0001f, along.sqrMagnitude));
                if ((point - spot).sqrMagnitude < (closest - spot).sqrMagnitude) closest = point;
            }

            return closest;
        }

        /// <summary>Takes a road down below the railway, with a ramp on both sides.</summary>
        HeightGrid.Strip Dip(MapSource.Underpass pass)
        {
            // The grid has a point every 2 m, so the land has to be level for some way beside the road.
            const float level = 3f, sides = 5.5f, flat = 6f, slope = 0.08f;
            HeightGrid.Strip road = Follow(MapSource.ToPoints(pass.points), pass.width, level, level + sides, 0f);
            float lowest = surface.Sample(pass.x, pass.z) - UnderpassRoof - UnderpassHeight - VillageRoadTop;
            for (int i = 0; i < road.Points.Count; i++)
            {
                float ramp = Mathf.Max(0f, (road.Points[i] - pass.Middle).magnitude - flat) * slope;
                road.Heights[i] = Mathf.Min(road.Heights[i], lowest + ramp);
            }

            return road;
        }

        /// <summary>The valley below a high bridge: the banks of the highway or railway end some way before the river.</summary>
        static IEnumerable<HeightGrid.Strip> Openings(MapSource.Bridge bridge, MapSource map)
        {
            // The ends of the decks reach at least so far from the river.
            const float step = 2f, beside = 3f, floor = 2.5f, end = 14f;
            List<Vector2> deck = MapSource.ToPoints(bridge.points);
            foreach (MapSource.Waterway river in map.waterways)
            {
                List<Vector2> line = MapSource.ToPoints(river.points);
                var opening = new HeightGrid.Strip { Points = new List<Vector2>(), Heights = new List<float>(), Inner = floor, Outer = end };
                for (int i = 1; i < line.Count; i++)
                {
                    int pieces = Mathf.CeilToInt((line[i] - line[i - 1]).magnitude / step);
                    for (int k = 0; k < pieces; k++)
                    {
                        Vector2 point = Vector2.Lerp(line[i - 1], line[i], (float)k / pieces);
                        if (DistanceTo(deck, point) > bridge.width * 0.5f + beside) continue;
                        opening.Points.Add(point);
                        opening.Heights.Add(Mathf.Lerp(river.bed[i - 1], river.bed[i], (float)k / pieces));
                    }
                }

                if (opening.Points.Count > 1) yield return opening;
            }
        }

        /// <summary>Village roads cross the river on a low causeway. Keeps them at least "clearance" above the floor of the valley, with a ramp on both sides.</summary>
        static HeightGrid.Strip Causeway(HeightGrid.Strip strip, MapSource map, float clearance)
        {
            const float deck = 9f, reach = 20f;
            foreach (MapSource.Waterway river in map.waterways)
            {
                if (!river.HasWater) continue;

                List<Vector2> line = MapSource.ToPoints(river.points);
                for (int i = 1; i < strip.Points.Count; i++)
                {
                    if (!Crossing(strip.Points[i - 1], strip.Points[i], line, out Vector2 crossing, out int next)) continue;

                    float lowest = Mathf.Max(river.bed[next - 1], river.bed[next]) + clearance;
                    float missing = lowest - Mathf.Min(strip.Heights[i - 1], strip.Heights[i]);
                    for (int k = 0; k < strip.Points.Count && missing > 0f; k++)
                    {
                        float ramp = Mathf.Clamp01(((strip.Points[k] - crossing).magnitude - deck) / reach);
                        strip.Heights[k] += missing * (1f - ramp * ramp * (3f - 2f * ramp));
                    }
                }
            }

            return strip;
        }

        /// <summary>Where a piece of road crosses a line, and which point of the line comes next.</summary>
        static bool Crossing(Vector2 from, Vector2 to, List<Vector2> line, out Vector2 crossing, out int next)
        {
            for (next = 1; next < line.Count; next++)
            {
                Vector2 road = to - from, river = line[next] - line[next - 1], between = line[next - 1] - from;
                float turn = road.x * river.y - road.y * river.x;
                if (Mathf.Abs(turn) < 0.0001f) continue;

                float along = (between.x * river.y - between.y * river.x) / turn, across = (between.x * road.y - between.y * road.x) / turn;
                crossing = from + road * along;
                if (along >= 0f && along < 1f && across >= 0f && across < 1f) return true;
            }

            crossing = from;
            return false;
        }

        /// <summary>Ground around the bus stop, level with the highway if that is next to it.</summary>
        HeightGrid.Strip Platform(MapSource.Landmark stop, MapSource map)
        {
            const float nextTo = 25f;
            var spot = new Vector2(stop.x, stop.z);
            Vector2 road = map.roads.Where(way => way.IsHighway).Select(way => Closest(MapSource.ToPoints(way.points), spot)).OrderBy(point => (point - spot).sqrMagnitude).First();
            if ((road - spot).magnitude > nextTo) road = spot;
            return Area(new List<Vector2> { spot + new Vector2(-1f, -1f), spot + new Vector2(-1f, 1f), spot + new Vector2(1f, 1f), spot + new Vector2(1f, -1f) }, surface.Sample(road.x, road.y), 5f, 14f);
        }
    }
}
