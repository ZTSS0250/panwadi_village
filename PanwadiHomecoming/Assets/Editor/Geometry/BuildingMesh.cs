using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// Raises a house from a real footprint. Heights count from its floor.
    /// </summary>
    static class BuildingMesh
    {
        /// <summary>The solid version reaches so far into the ground, because the land under a house is not level.</summary>
        const float FoundationDepth = 3.2f;
        const float PlatformHeight = 0.45f;
        const float SlabThickness = 0.1f;
        const float Railing = 0.85f;

        public static void AppendDetailed(MeshBuffer mesh, House house)
        {
            for (int wall = 0; wall < house.Outline.Count; wall++)
            {
                AppendFoot(mesh, house, wall);
                AppendWall(mesh, house, wall);
                AppendGable(mesh, house, wall, BuildingAtlas.CellSize);
            }

            AppendPlatforms(mesh, house);
            AppendSlabs(mesh, house, true);
            RoofMesh.AppendDetailed(mesh, house);
        }

        /// <summary>Only what can be seen from far away. It also casts the shadows and stops the player, so it is closed and reaches deep into the ground.</summary>
        public static void AppendSimple(MeshBuffer mesh, House house)
        {
            const float aboveFoot = 1.3f;
            Rect foot = BuildingAtlas.Of(house.IsOld ? AtlasExtra.StoneFoot : AtlasExtra.CementFoot);
            for (int wall = 0; wall < house.Outline.Count; wall++)
            {
                AppendPanel(mesh, house.Start(wall), house.End(wall), -FoundationDepth, 0f, foot);
                AppendWall(mesh, house, wall);
                if (house.Parapet > 0f) AppendPanel(mesh, house.Start(wall), house.End(wall), house.WallHeight, house.WallHeight + house.Parapet, Plain(house.LookOf(wall, house.Floors - 1), aboveFoot, house.Parapet));
                AppendGable(mesh, house, wall, float.MaxValue);
            }

            AppendPlatforms(mesh, house);
            AppendSlabs(mesh, house, false);
            RoofMesh.AppendSimple(mesh, house);
        }

        /// <summary>Upright blocks that stop the player: the house itself comes first, then the platforms in front of it.</summary>
        public static List<(List<Vector2> outline, float bottom, float top)> Blocks(House house)
        {
            var blocks = new List<(List<Vector2>, float, float)> { (house.Outline, -FoundationDepth, house.Top) };
            foreach (Ledge platform in Platforms(house)) blocks.Add((platform.Outline, platform.Bottom, platform.Top));
            return blocks;
        }

        /// <summary>What reaches out of the walls above the heads of people: eaves, slabs and balconies, as upright blocks.</summary>
        public static List<(List<Vector2> outline, float bottom, float top)> Overhangs(House house)
        {
            List<(List<Vector2>, float, float)> blocks = RoofMesh.Blocks(house);
            foreach ((Ledge slab, bool isBalcony) in Slabs(house)) blocks.Add((slab.Outline, slab.Bottom, slab.Top + (isBalcony ? Railing : 0f)));
            return blocks;
        }

        /// <summary>Panel facing out of a clockwise outline. Seen from outside, "to" is on the left.</summary>
        public static void AppendPanel(MeshBuffer mesh, Vector2 from, Vector2 to, float bottom, float top, Rect uv) =>
            mesh.AddQuad(Lift(to, bottom), Lift(to, top), Lift(from, top), Lift(from, bottom), uv);

        public static Vector3 Lift(Vector2 point, float height) => new Vector3(point.x, height, point.y);

        static Rect Plain(WallLook look, float bottom, float height) => BuildingAtlas.Part(BuildingAtlas.Wall(look, WallBay.Plain), 0f, bottom, BuildingAtlas.CellSize, height);

        static int Pieces(float length, float longest) => Mathf.Max(1, Mathf.CeilToInt(length / longest - 0.1f));

        /// <summary>The foundation, down to the lowest ground beside this wall.</summary>
        static void AppendFoot(MeshBuffer mesh, House house, int wall)
        {
            const float cell = BuildingAtlas.CellSize, hidden = 0.4f, level = -0.1f, step = 1.5f;
            Vector2 from = house.Start(wall), to = house.End(wall);
            float length = house.Length(wall), lowest = 0f;
            int samples = Pieces(length, step);
            for (int i = 0; i <= samples; i++) lowest = Mathf.Min(lowest, house.Ground(Vector2.Lerp(from, to, (float)i / samples)));

            float bottom = lowest - hidden, shown = Mathf.Min(cell, -bottom);
            int pieces = lowest < level ? Pieces(length, cell) : 1;
            Rect uv = BuildingAtlas.Part(BuildingAtlas.Of(house.IsOld ? AtlasExtra.StoneFoot : AtlasExtra.CementFoot), 0f, cell - shown, cell, shown);
            for (int i = 0; i < pieces; i++) AppendPanel(mesh, Vector2.Lerp(from, to, (float)i / pieces), Vector2.Lerp(from, to, (float)(i + 1) / pieces), bottom, 0f, uv);
        }

        static void AppendWall(MeshBuffer mesh, House house, int wall)
        {
            Vector2 from = house.Start(wall), along = (house.End(wall) - from).normalized;
            for (int floor = 0; floor < house.Floors; floor++)
            {
                List<House.Panel> panels = house.Panels(wall, floor);
                int door = house.DoorIndex(wall, floor, panels);
                for (int i = 0; i < panels.Count; i++)
                {
                    House.Panel panel = panels[i];
                    Rect uv = BuildingAtlas.Part(house.Texture(wall, floor, i, panel, i == door), panel.Left, 0f, panel.Width, house.ShownOfCell);
                    if (House.IsMirrored(panel, floor, i, i == door)) uv = new Rect(uv.xMax, uv.yMin, -uv.width, uv.height);
                    AppendPanel(mesh, from + along * panel.From, from + along * panel.To, floor * house.FloorHeight, (floor + 1) * house.FloorHeight, uv);
                }
            }
        }

        /// <summary>The part of a wall between the height of the eaves and a sloping roof.</summary>
        static void AppendGable(MeshBuffer mesh, House house, int wall, float longest)
        {
            const float aboveFoot = 0.6f;
            if (house.Roof == House.RoofKind.Flat) return;

            Vector2 from = house.Start(wall), to = house.End(wall);
            float length = house.Length(wall);
            var stops = new List<float>();
            int pieces = Pieces(length, longest);
            for (int i = 0; i <= pieces; i++) stops.Add(length * i / pieces);
            float before = Vector2.Dot(from - house.Frame.Centre, house.Frame.Across), after = Vector2.Dot(to - house.Frame.Centre, house.Frame.Across), ridge = length * before / (before - after);
            if (house.HasRidge && before * after < 0f && !stops.Exists(stop => Mathf.Abs(stop - ridge) < 0.05f)) stops.Add(ridge);
            stops.Sort();

            Vector2 outwards = house.Outwards(wall);
            for (int i = 1; i < stops.Count; i++)
            {
                Vector2 right = Vector2.Lerp(from, to, stops[i - 1] / length), left = Vector2.Lerp(from, to, stops[i] / length);
                float rightTop = house.RoofHeight(right) - house.WallHeight, leftTop = house.RoofHeight(left) - house.WallHeight, width = Mathf.Min(BuildingAtlas.CellSize, stops[i] - stops[i - 1]);
                if (Mathf.Max(leftTop, rightTop) < 0.02f) continue;

                Rect uv = BuildingAtlas.Part(BuildingAtlas.Wall(house.LookOf(wall, 0), WallBay.Plain), 0f, aboveFoot, width, 1f);
                int first = mesh.Vertices.Count;
                Corner(left, 0f, uv.xMin);
                if (leftTop > 0.01f) Corner(left, leftTop, uv.xMin);
                if (rightTop > 0.01f) Corner(right, rightTop, uv.xMax);
                Corner(right, 0f, uv.xMax);
                for (int corner = first + 2; corner < mesh.Vertices.Count; corner++) mesh.AddTriangle(first, corner - 1, corner);

                void Corner(Vector2 spot, float height, float u) =>
                    mesh.AddVertex(Lift(spot, house.WallHeight + height), Lift(outwards, 0f), new Vector2(u, uv.yMin + Mathf.Min(height, BuildingAtlas.CellSize - aboveFoot) * uv.height));
            }
        }

        /// <summary>A block in front of a wall.</summary>
        struct Ledge
        {
            /// <summary>The part of the wall it stands at, in the direction of the outline.</summary>
            public Vector2 From, To;
            /// <summary>From the wall to its front.</summary>
            public Vector2 Out;
            public float Bottom, Top;

            public List<Vector2> Outline => new List<Vector2> { From + Out, To + Out, To, From };
        }

        /// <summary>The otla: low platforms on both sides of the door where people sit.</summary>
        static IEnumerable<Ledge> Platforms(House house)
        {
            const float doorway = 0.75f, shortest = 0.8f, deepest = -0.8f, highest = 0.25f, hidden = 0.3f;
            if (house.PlatformDepth <= 0f) yield break;

            Vector2 start = house.Start(house.Front), along = (house.End(house.Front) - start).normalized, outwards = house.Outwards(house.Front) * house.PlatformDepth;
            List<House.Panel> panels = house.Panels(house.Front, 0);
            House.Panel doorPanel = panels[house.DoorPanel(panels)];
            float door = (doorPanel.From + doorPanel.To) * 0.5f;
            foreach ((float left, float right) in new[] { (0f, door - doorway), (door + doorway, house.Length(house.Front)) })
            {
                if (right - left < shortest) continue;

                Vector2 from = start + along * left, to = start + along * right;
                float atFrom = house.Ground(from + outwards), atTo = house.Ground(to + outwards);
                // Not where the land falls or rises steeply in front of the house.
                if (Mathf.Min(atFrom, atTo) < deepest || Mathf.Max(atFrom, atTo) > highest) continue;
                yield return new Ledge { From = from, To = to, Out = outwards, Bottom = Mathf.Min(atFrom, atTo) - hidden, Top = PlatformHeight };
            }
        }

        static void AppendPlatforms(MeshBuffer mesh, House house)
        {
            // The part of the atlas cell that shows the front face ends so many metres above the bottom of the cell.
            const float faceHeight = 0.6f, topPicture = 1.5f;
            float faceTop = house.IsOld ? 1.35f : 0.6f;
            Rect cell = BuildingAtlas.Of(AtlasExtra.Platform);
            foreach (Ledge platform in Platforms(house))
            {
                float shown = Mathf.Min(faceHeight, platform.Top - platform.Bottom);
                AppendLedge(mesh, platform, BuildingAtlas.Part(cell, 0f, topPicture, BuildingAtlas.CellSize, house.PlatformDepth), BuildingAtlas.Part(cell, 0f, faceTop - shown, BuildingAtlas.CellSize, shown), false);
            }
        }

        /// <summary>The edges of the floors, which keep sun and rain off the wall below, and a balcony on some houses.</summary>
        static IEnumerable<(Ledge slab, bool isBalcony)> Slabs(House house)
        {
            const float slabDepth = 0.45f, balconyDepth = 0.95f;
            for (int floor = 1; floor <= house.Floors; floor++)
            {
                bool isBalcony = house.HasBalcony && floor == 1;
                if (!isBalcony && !house.HasSlabs) continue;

                float top = floor * house.FloorHeight - 0.01f;
                yield return (new Ledge { From = house.Start(house.Front), To = house.End(house.Front), Out = house.Outwards(house.Front) * (isBalcony ? balconyDepth : slabDepth), Bottom = top - SlabThickness, Top = top }, isBalcony);
            }
        }

        static void AppendSlabs(MeshBuffer mesh, House house, bool isDetailed)
        {
            Rect cell = BuildingAtlas.Of(AtlasExtra.Slab);
            foreach ((Ledge slab, bool isBalcony) in Slabs(house))
            {
                Vector2 from = slab.From, to = slab.To, outwards = slab.Out;
                float top = slab.Top;
                Rect above = BuildingAtlas.Part(cell, 0f, 0f, BuildingAtlas.CellSize, outwards.magnitude), side = BuildingAtlas.Part(cell, 0f, 0f, BuildingAtlas.CellSize, SlabThickness);
                if (isDetailed)
                {
                    AppendLedge(mesh, slab, above, side, true);
                }
                else
                {
                    AppendPanel(mesh, from + outwards, to + outwards, slab.Bottom, top, side);
                    mesh.AddQuad(Lift(to + outwards, top), Lift(to, top), Lift(from, top), Lift(from + outwards, top), above);
                }

                if (!isBalcony) continue;

                // Railings are plastered, also on houses of bare brick.
                WallLook look = house.LookOf(house.Front, 0);
                Rect wall = Plain(look == WallLook.Brick || look == WallLook.BrickWithColumns ? WallLook.Cement : look, 1.3f, Railing);
                foreach ((Vector2 a, Vector2 b) in new[] { (from, from + outwards), (from + outwards, to + outwards), (to + outwards, to) })
                {
                    AppendPanel(mesh, a, b, top, top + Railing, wall);
                    if (isDetailed) AppendPanel(mesh, b, a, top, top + Railing, wall);
                }
            }
        }

        static void AppendLedge(MeshBuffer mesh, Ledge ledge, Rect above, Rect side, bool isSeenFromBelow)
        {
            Vector2 from = ledge.From, to = ledge.To, outerFrom = from + ledge.Out, outerTo = to + ledge.Out;
            int pieces = Pieces((to - from).magnitude, BuildingAtlas.CellSize);
            for (int i = 0; i < pieces; i++)
            {
                float start = (float)i / pieces, end = (float)(i + 1) / pieces;
                Vector2 a = Vector2.Lerp(from, to, start), b = Vector2.Lerp(from, to, end);
                AppendPanel(mesh, a + ledge.Out, b + ledge.Out, ledge.Bottom, ledge.Top, side);
                mesh.AddQuad(Lift(b + ledge.Out, ledge.Top), Lift(b, ledge.Top), Lift(a, ledge.Top), Lift(a + ledge.Out, ledge.Top), above);
                if (isSeenFromBelow) mesh.AddQuad(Lift(a + ledge.Out, ledge.Bottom), Lift(a, ledge.Bottom), Lift(b, ledge.Bottom), Lift(b + ledge.Out, ledge.Bottom), above);
            }

            var narrow = new Rect(side.x, side.y, side.width * Mathf.Min(1f, ledge.Out.magnitude / BuildingAtlas.CellSize), side.height);
            AppendPanel(mesh, outerTo, to, ledge.Bottom, ledge.Top, narrow);
            AppendPanel(mesh, from, outerFrom, ledge.Bottom, ledge.Top, narrow);
        }
    }
}
