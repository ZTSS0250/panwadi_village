using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Roofs: clay tiles and metal sheets on old low houses and sheds, flat concrete with everything that stands on it on the others.</summary>
    static class RoofMesh
    {
        const float Thickness = 0.07f;
        const float ParapetThickness = 0.13f;

        public static void AppendDetailed(MeshBuffer mesh, House house)
        {
            if (house.Roof != House.RoofKind.Flat)
            {
                AppendSloping(mesh, house, true);
                if (house.Roof == House.RoofKind.Sheet && house.RoofPlan != null) AppendStones(mesh, house);
                return;
            }

            AppendLid(mesh, house, house.WallHeight, Vector2.zero);
            if (house.Parapet > 0f) AppendParapet(mesh, house);
            if (house.IsUnfinished) AppendColumns(mesh, house);
            AppendStairRoomAndTank(mesh, house, true);
        }

        public static void AppendSimple(MeshBuffer mesh, House house)
        {
            if (house.Roof != House.RoofKind.Flat)
            {
                AppendSloping(mesh, house, false);
                return;
            }

            AppendLid(mesh, house, house.WallHeight, Vector2.zero);
            AppendStairRoomAndTank(mesh, house, false);
        }

        // ---------------------------------------------------------------- sloping roofs

        static void AppendSloping(MeshBuffer mesh, House house, bool isDetailed)
        {
            if (house.RoofPlan == null)
            {
                // The gradient of House.RoofHeight.
                Vector2 low = house.Frame.Across * house.LowSide;
                AppendLid(mesh, house, 0f, low * (house.RoofHeight(house.Frame.Centre) - house.RoofHeight(house.Frame.Centre + low)));
                return;
            }

            foreach (float side in house.Slopes) AppendSlope(mesh, house, side, isDetailed);
        }

        /// <summary>The parts of a sloping roof with its eaves, as upright blocks.</summary>
        public static List<(List<Vector2> outline, float bottom, float top)> Blocks(House house)
        {
            var blocks = new List<(List<Vector2>, float, float)>();
            if (house.RoofPlan == null) return blocks;

            foreach (float side in house.Slopes)
            {
                foreach (List<Vector2> part in house.RoofPlan.Slope(side, house.HasRidge))
                {
                    List<Vector2> outline = part.ConvertAll(spot => house.RoofPlan.OnMap(spot, side));
                    float[] heights = outline.ConvertAll(house.RoofHeight).ToArray();
                    blocks.Add((outline, Mathf.Min(heights), Mathf.Max(heights) + Thickness));
                }
            }

            return blocks;
        }

        static void AppendSlope(MeshBuffer mesh, House house, float side, bool isDetailed)
        {
            const float same = 0.01f;
            Vector2 centre = house.Frame.Centre, down = house.Frame.Across * side;
            List<List<Vector2>> parts = house.RoofPlan.Slope(side, house.HasRidge);
            Vector2 from = parts[0][0], to = from;
            foreach (List<Vector2> part in parts)
            {
                foreach (Vector2 corner in part)
                {
                    from = Vector2.Min(from, corner);
                    to = Vector2.Max(to, corner);
                }
            }

            // House.RoofHeight goes on in a straight line beyond the walls.
            float fall = house.RoofHeight(centre) - house.RoofHeight(centre + down), perMetre = Mathf.Sqrt(1f + fall * fall);
            Vector3 normal = BuildingMesh.Lift(down * fall, 1f).normalized, below = Vector3.up * -Thickness;
            float width = to.x - from.x, rise = (to.y - from.y) * perMetre, size = BuildingAtlas.SizeOf(house.RoofTexture);
            // From afar one picture may cover the whole slope. A small one would show its ribs far too wide.
            bool isDivided = isDetailed || size < BuildingAtlas.CellSize;
            int columns = isDivided ? Mathf.Max(1, Mathf.RoundToInt(width / size)) : 1, rows = isDivided ? Mathf.CeilToInt(rise / size) : 1;
            Rect cell = BuildingAtlas.Of(house.RoofTexture), picture = BuildingAtlas.Part(cell, 0f, 0f, size, Mathf.Min(size, rise / rows)), poles = BuildingAtlas.Of(AtlasExtra.RoofPoles);
            Vector2 tile = new Vector2((to.x - from.x) / columns, (to.y - from.y) / rows);
            foreach (List<Vector2> part in parts)
            {
                for (int row = 0; row < rows; row++)
                {
                    float bottom = from.y + tile.y * row;
                    List<Vector2> strip = Polygon.Between(part, Vector2.up, bottom, bottom + tile.y);
                    for (int column = 0; column < columns; column++)
                    {
                        float left = from.x + tile.x * column;
                        List<Vector2> shape = Polygon.Between(strip, Vector2.right, left, left + tile.x);
                        AppendShape(shape, new Vector2(left, bottom), tile, picture, true);
                        if (isDetailed && ReachesBeyondWalls(shape)) AppendShape(shape, new Vector2(left, bottom), tile, poles, false);
                    }
                }

                // The solid version needs the underside too: it stops the player's head on the platform below the eaves.
                if (!isDetailed)
                {
                    AppendShape(part, from, to - from, poles, false);
                    continue;
                }

                for (int corner = 0; corner < part.Count; corner++)
                {
                    Vector2 a = part[corner], b = part[(corner + 1) % part.Count];
                    if (Mathf.Abs(a.y) < same && Mathf.Abs(b.y) < same) continue; // The ridge or the middle of the slope.
                    if (Mathf.Abs(a.x - b.x) > same) AppendEdge(a, b);
                    else foreach ((Vector2 start, Vector2 end) in Uncovered(a, b, a.x < part[(corner + 2) % part.Count].x)) AppendEdge(start, end);
                }
            }

            Vector3 On(Vector2 spot)
            {
                Vector2 place = house.RoofPlan.OnMap(spot, side);
                return BuildingMesh.Lift(place, house.RoofHeight(place) + Thickness);
            }

            Vector2 At(Vector2 spot, Vector2 start, Vector2 whole, Rect uv) => new Vector2(uv.x + uv.width * (spot.x - start.x) / whole.x, uv.y + uv.height * (spot.y - start.y) / whole.y);

            // Everything else of the underside is hidden inside the house.
            bool ReachesBeyondWalls(List<Vector2> shape)
            {
                List<Vector2> onMap = shape.ConvertAll(spot => house.RoofPlan.OnMap(spot, side));
                return onMap.Exists(spot => !Polygon.Contains(house.Outline, spot)) || house.Outline.Exists(corner => Polygon.Contains(onMap, corner));
            }

            // The top of the roof or its underside.
            void AppendShape(List<Vector2> shape, Vector2 start, Vector2 whole, Rect uv, bool isTop)
            {
                if (shape.Count < 3 || Mathf.Abs(Polygon.SignedArea(shape)) < 0.001f) return;
                int first = mesh.Vertices.Count;
                foreach (Vector2 spot in shape) mesh.AddVertex(isTop ? On(spot) : On(spot) + below, isTop ? normal : -normal, At(spot, start, whole, uv));
                for (int corner = 2; corner < shape.Count; corner++) mesh.AddTriangle(first, first + (isTop ? corner - 1 : corner), first + (isTop ? corner : corner - 1));
            }

            // Corners run clockwise, so the open air is on the left of the way from a to b.
            void AppendEdge(Vector2 a, Vector2 b)
            {
                Vector3 start = On(a), end = On(b);
                float length = (end - start).magnitude;
                int pieces = Mathf.Max(1, Mathf.CeilToInt(length / size - 0.1f));
                Rect edge = BuildingAtlas.Part(cell, 0f, 0.02f, Mathf.Min(size, length / pieces), Thickness);
                for (int i = 0; i < pieces; i++)
                {
                    Vector3 near = Vector3.Lerp(start, end, (float)i / pieces), far = Vector3.Lerp(start, end, (i + 1f) / pieces);
                    mesh.AddQuad(far + below, far, near, near + below, edge);
                }
            }

            // The pieces of a side edge where the roof does not go on beside it.
            IEnumerable<(Vector2, Vector2)> Uncovered(Vector2 a, Vector2 b, bool isLeft)
            {
                float low = float.MaxValue, high = float.MinValue;
                foreach (List<Vector2> other in parts)
                {
                    if (other.Exists(corner => isLeft ? corner.x > a.x + same : corner.x < a.x - same)) continue;
                    foreach (Vector2 corner in other)
                    {
                        if (Mathf.Abs(corner.x - a.x) > same) continue;
                        low = Mathf.Min(low, corner.y);
                        high = Mathf.Max(high, corner.y);
                    }
                }

                float bottom = Mathf.Min(a.y, b.y), top = Mathf.Max(a.y, b.y);
                if (low >= high) low = high = top;
                foreach ((float start, float end) in new[] { (bottom, Mathf.Min(low, top)), (Mathf.Max(high, bottom), top) })
                {
                    if (end - start < same) continue;
                    Vector2 under = new Vector2(a.x, start), over = new Vector2(a.x, end);
                    yield return a.y < b.y ? (under, over) : (over, under);
                }
            }
        }

        /// <summary>Heavy stones keep the wind from lifting the metal sheets.</summary>
        static void AppendStones(MeshBuffer mesh, House house)
        {
            int count = 3 + (int)(house.Chance(30) * 4f);
            Rect stone = BuildingAtlas.Quarter(AtlasExtra.StoneAndEarth, 0, 0);
            for (int i = 0; i < count; i++)
            {
                float across = (house.Chance(31 + i * 4) * 2f - 1f) * (house.Frame.HalfWidth - 0.1f), along = ((i + 0.2f + 0.6f * house.Chance(32 + i * 4)) / count * 2f - 1f) * (house.Frame.HalfLength - 0.1f);
                Vector2 spot = house.Frame.Centre + house.Frame.Along * along + house.Frame.Across * across;
                if (!Polygon.Contains(house.Outline, spot)) continue;
                float turn = house.Chance(33 + i * 4) * Mathf.PI, roof = house.RoofHeight(spot) + Thickness;
                AppendBlock(mesh, spot, new Vector2(Mathf.Sin(turn), Mathf.Cos(turn)), 0.1f + 0.07f * house.Chance(34 + i * 4), 0.09f, roof - 0.03f, roof + 0.13f, stone, stone);
            }
        }

        // ---------------------------------------------------------------- flat roofs

        /// <summary>One flat surface over the whole outline. "fall" says how many metres it falls per metre, and which way.</summary>
        static void AppendLid(MeshBuffer mesh, House house, float height, Vector2 fall)
        {
            Polygon.Box frame = house.Frame;
            Rect uv = BuildingAtlas.Of(house.RoofTexture);
            Vector3 normal = new Vector3(fall.x, 1f, fall.y).normalized;
            int first = mesh.Vertices.Count;
            foreach (Vector2 point in house.Outline)
            {
                Vector2 spot = point - frame.Centre;
                float u = Mathf.Clamp01(Vector2.Dot(spot, frame.Along) / frame.HalfLength * 0.5f + 0.5f), v = Mathf.Clamp01(Vector2.Dot(spot, frame.Across) / frame.HalfWidth * -0.5f * house.LowSide + 0.5f);
                mesh.AddVertex(BuildingMesh.Lift(point, height > 0f ? height : house.RoofHeight(point)), normal, new Vector2(uv.x + uv.width * u, uv.y + uv.height * v));
            }

            foreach (int index in Polygon.Triangulate(house.Outline)) mesh.Triangles.Add(first + index);
        }

        static void AppendParapet(MeshBuffer mesh, House house)
        {
            const float aboveFoot = 1.3f;
            float bottom = house.WallHeight, top = bottom + house.Parapet;
            List<Vector2> inner = Polygon.Grow(house.Outline, -ParapetThickness);
            for (int wall = 0; wall < house.Outline.Count; wall++)
            {
                Vector2 from = house.Start(wall), to = house.End(wall), along = (to - from).normalized, innerFrom = inner[wall], innerTo = inner[(wall + 1) % inner.Count];
                Rect cell = BuildingAtlas.Wall(house.LookOf(wall, house.Floors - 1), WallBay.Plain);
                foreach (House.Panel panel in house.Panels(wall, house.Floors)) BuildingMesh.AppendPanel(mesh, from + along * panel.From, from + along * panel.To, bottom, top, BuildingAtlas.Part(cell, panel.Left, aboveFoot, panel.Width, house.Parapet));

                BuildingMesh.AppendPanel(mesh, innerTo, innerFrom, bottom, top, BuildingAtlas.Part(cell, 0f, aboveFoot, BuildingAtlas.CellSize, house.Parapet));
                mesh.AddQuad(BuildingMesh.Lift(to, top), BuildingMesh.Lift(innerTo, top), BuildingMesh.Lift(innerFrom, top), BuildingMesh.Lift(from, top), BuildingAtlas.Part(BuildingAtlas.Of(AtlasExtra.Slab), 0f, 0f, BuildingAtlas.CellSize, ParapetThickness));
            }
        }

        /// <summary>Columns with steel rods standing out of them wait for the next floor.</summary>
        static void AppendColumns(MeshBuffer mesh, House house)
        {
            const float half = 0.115f, fromEdge = 0.13f, rodRadius = 0.011f;
            const int mostColumns = 4, rodsPerColumn = 2;
            List<Vector2> corners = Polygon.Grow(house.Outline, -fromEdge);
            float height = 0.35f + 0.55f * house.Chance(40), rods = 0.5f + 0.4f * house.Chance(41);
            Rect concrete = BuildingAtlas.Part(BuildingAtlas.Quarter(AtlasExtra.TankAndColumn, 0, 0), 0f, 0f, half * 2f, height), steel = BuildingAtlas.Quarter(AtlasExtra.TankAndColumn, 1, 0);
            for (int i = 0; i < corners.Count && i < mostColumns; i++)
            {
                float top = house.WallHeight + height;
                AppendBlock(mesh, corners[i], house.Frame.Along, half, half, house.WallHeight, top, concrete, concrete);
                for (int k = 0; k < rodsPerColumn; k++)
                {
                    Vector2 foot = corners[i] + OnCircle(k, rodsPerColumn) * (half * 0.75f);
                    float end = top + rods * (0.7f + 0.3f * house.Chance(50 + i * rodsPerColumn + k));
                    for (int side = 0; side < 3; side++) BuildingMesh.AppendPanel(mesh, foot + OnCircle(side, 3) * rodRadius, foot + OnCircle(side + 1, 3) * rodRadius, top, end, steel);
                }
            }
        }

        /// <summary>The small room over the stairs, and a water tank on top of it or in a corner of the roof.</summary>
        static void AppendStairRoomAndTank(MeshBuffer mesh, House house, bool isDetailed)
        {
            const float halfLength = 1.3f, halfWidth = 1f, roomHeight = 2.25f, tankRadius = 0.55f;
            Vector2 spot = house.Frame.Centre;
            float floor = house.WallHeight;
            bool hasRoom = house.HasStairRoom && FindCorner(house, halfLength, halfWidth, 60, out spot);
            if (hasRoom)
            {
                Rect cell = BuildingAtlas.Of(AtlasExtra.StairRoom), wall = BuildingAtlas.Part(BuildingAtlas.Wall(WallLook.Cement, WallBay.Plain), 0f, 0f, 2f, roomHeight);
                // The door opens to the middle of the roof.
                Vector2 door = Vector2.Dot(house.Frame.Centre - spot, house.Frame.Across) < 0f ? house.Frame.Across * -1f : house.Frame.Across;
                AppendBlock(mesh, spot, house.Frame.Along, halfLength, halfWidth, floor, floor + roomHeight, wall, BuildingAtlas.Of(AtlasExtra.ConcreteRoof), door, BuildingAtlas.Part(cell, 0.2f, 0f, 2.6f, roomHeight));
                floor += roomHeight;
            }

            if (house.HasTank && (hasRoom || FindCorner(house, tankRadius, tankRadius, 61, out spot))) AppendTank(mesh, spot, floor, tankRadius, house.Chance(62) < 0.7f ? 0 : 1, isDetailed ? 8 : 5);
        }

        /// <summary>A corner of the roof where something of this size fits. Each house starts looking at another one.</summary>
        static bool FindCorner(House house, float halfLength, float halfWidth, int question, out Vector2 spot)
        {
            const float fromEdge = 0.3f;
            Polygon.Box frame = house.Frame;
            int start = (int)(house.Chance(question) * 4f);
            for (int i = 0; i < 4; i++)
            {
                int corner = (start + i) % 4;
                spot = frame.Centre + frame.Along * ((frame.HalfLength - halfLength - fromEdge) * (corner % 2 == 0 ? -1f : 1f)) + frame.Across * ((frame.HalfWidth - halfWidth - fromEdge) * (corner < 2 ? -1f : 1f));
                if (frame.HalfLength > halfLength + fromEdge && frame.HalfWidth > halfWidth + fromEdge && Corners(spot, frame.Along, halfLength + 0.1f, halfWidth + 0.1f).TrueForAll(point => Polygon.Contains(house.Outline, point))) return true;
            }

            spot = frame.Centre;
            return false;
        }

        static void AppendTank(MeshBuffer mesh, Vector2 centre, float floor, float radius, int colour, int sides)
        {
            const float height = 1.1f;
            Rect uv = BuildingAtlas.Quarter(AtlasExtra.TankAndColumn, colour, 1);
            float top = floor + height;
            for (int i = 0; i < sides; i++)
            {
                Vector2 a = centre + OnCircle(i, sides) * radius, b = centre + OnCircle(i + 1, sides) * radius;
                BuildingMesh.AppendPanel(mesh, a, b, floor, top, uv);
                int hub = mesh.AddVertex(BuildingMesh.Lift(centre, top + 0.12f), Vector3.up, uv.center);
                int left = mesh.AddVertex(BuildingMesh.Lift(a, top), Vector3.up, uv.min);
                int right = mesh.AddVertex(BuildingMesh.Lift(b, top), Vector3.up, uv.max);
                mesh.AddTriangle(hub, left, right);
            }
        }

        // ---------------------------------------------------------------- small parts

        /// <summary>Upright box without a bottom. The side that faces in the direction "front" shows another picture.</summary>
        static void AppendBlock(MeshBuffer mesh, Vector2 centre, Vector2 along, float halfLength, float halfWidth, float bottom, float top, Rect side, Rect above, Vector2 front = default, Rect frontSide = default)
        {
            List<Vector2> corners = Corners(centre, along, halfLength, halfWidth);
            for (int i = 0; i < 4; i++)
            {
                Vector2 from = corners[i], to = corners[(i + 1) % 4];
                bool isFront = Vector2.Dot((from + to) * 0.5f - centre, front) > halfWidth * 0.9f;
                BuildingMesh.AppendPanel(mesh, from, to, bottom, top, isFront ? frontSide : side);
            }

            mesh.AddQuad(BuildingMesh.Lift(corners[3], top), BuildingMesh.Lift(corners[0], top), BuildingMesh.Lift(corners[1], top), BuildingMesh.Lift(corners[2], top), above);
        }

        /// <summary>Clockwise on the map, starting with a long side.</summary>
        static List<Vector2> Corners(Vector2 centre, Vector2 along, float halfLength, float halfWidth)
        {
            Vector2 length = along * halfLength, width = new Vector2(along.y, -along.x) * halfWidth;
            return new List<Vector2> { centre - length - width, centre + length - width, centre + length + width, centre - length + width };
        }

        /// <summary>Points run clockwise on the map, like the outlines.</summary>
        static Vector2 OnCircle(int step, int steps)
        {
            float angle = step * 2f * Mathf.PI / steps;
            return new Vector2(Mathf.Sin(angle), Mathf.Cos(angle));
        }
    }
}
