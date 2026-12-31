using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// What one house looks like and how high it stands. The outline is real, the number of floors is measured from space, and so is how likely it is an old low house.
    /// A few large roofs of metal sheet can be seen from space too.
    /// Everything else is invented in the style of the region, until photos show the real house.
    /// </summary>
    sealed class House
    {
        /// <summary>Tiles and Shed have two slopes, Sheet has one.</summary>
        public enum RoofKind { Flat, Tiles, Sheet, Shed }

        /// <summary>A piece of wall that shows one cell of the atlas or a part of it.</summary>
        public struct Panel
        {
            /// <summary>Metres from the start of the wall.</summary>
            public float From, To;
            /// <summary>What it shows of the cell: metres from its left edge as seen from outside, and how many.</summary>
            public float Left, Width;
            public bool HasRoomForOpening;
        }

        /// <summary>A piece of wall that shows a window.</summary>
        public struct Window
        {
            /// <summary>Its place in the row of pieces.</summary>
            public int Index;
            public Panel Panel;
            /// <summary>The cell of the atlas is shown the other way round.</summary>
            public bool IsMirrored;
            /// <summary>Metres from the floor of the house to the foot of the piece, and its height.</summary>
            public float Foot, Tall;
            /// <summary>Metres of the cell that are shown from its foot up.</summary>
            public float Shown;

            /// <summary>Metres from the start of the wall to a spot so many metres from the left edge of the cell.</summary>
            public float Along(float left)
            {
                float share = (left - Panel.Left) / Panel.Width, length = Panel.To - Panel.From;
                return IsMirrored ? Panel.From + share * length : Panel.To - share * length;
            }

            /// <summary>Metres from the floor of the house to a spot so many metres above the foot of the cell.</summary>
            public float Height(float above) => Foot + above / Shown * Tall;
        }

        const float ShortestWallWithOpenings = 1.8f;
        const float TileSlope = 0.45f;
        const float SheetSlope = 0.12f;
        const float ShedSlope = 0.2f;
        const float WidestTiledRoof = 9f;
        // Panwadi in the census of 2011: about three roofs of tiles to two of sheet, and of the tiles two in five made by hand.
        const float TiledRoofs = 0.75f, HandMadeTiles = 0.4f;
        // A house cut into a slope is taller than others, so that its roof stays above the land behind it.
        const float LowestEaves = 0.9f;

        static readonly (WallLook, float)[] OldLooks = { (WallLook.Mud, 0.3f), (WallLook.WhitewashedMud, 0.27f), (WallLook.OldBrick, 0.25f), (WallLook.Limewash, 0.18f) };
        // In the photos of the region bare walls are nearly twice as common as painted ones.
        static readonly (WallLook, float)[] NewLooks =
        {
            (WallLook.BrickWithColumns, 0.13f), (WallLook.Brick, 0.12f), (WallLook.Cement, 0.17f), (WallLook.StainedCement, 0.14f), (WallLook.GroovedCement, 0.07f),
            (WallLook.White, 0.1f), (WallLook.WhiteAndBlue, 0.06f), (WallLook.Apricot, 0.06f), (WallLook.Turquoise, 0.05f), (WallLook.Pink, 0.05f), (WallLook.Peach, 0.05f)
        };
        static readonly (WallLook, float)[] BareLooks = { (WallLook.WashedBrick, 0.35f), (WallLook.Brick, 0.25f), (WallLook.Cement, 0.22f), (WallLook.StainedCement, 0.18f) };
        static readonly (WallLook, float)[] UnfinishedLooks = { (WallLook.BrickWithColumns, 0.6f), (WallLook.Brick, 0.4f) };

        public readonly List<Vector2> Outline;
        public readonly Polygon.Box Frame;
        /// <summary>The wall with the front door, or -1.</summary>
        public readonly int Front;
        /// <summary>The middle of the wall with the front door, or the middle of the house.</summary>
        public readonly Vector2 Doorway;
        /// <summary>Height of its floor on the map: the height of the land right in front of the door. The rest of the house stands on its foundation. All other heights count from the floor.</summary>
        public readonly float Floor;
        public readonly int Floors;
        public readonly float FloorHeight;
        public readonly RoofKind Roof;
        /// <summary>A sloping roof as seen from above. Null for a flat roof, and for one that ends at the walls because the house is too crooked.</summary>
        public readonly RoofPlan RoofPlan;
        public readonly AtlasExtra RoofTexture;
        /// <summary>The upper floor is waiting for plaster, or the columns on the roof for another floor.</summary>
        public readonly bool IsUnfinished;
        public readonly float Parapet;
        public readonly bool HasSlabs, HasBalcony, HasStairRoom, HasTank;
        /// <summary>Metres that the platforms beside the door reach into the open, 0 for none.</summary>
        public readonly float PlatformDepth;

        readonly MapSource.Building source;
        readonly LandUse land;
        readonly WallLook front, sides, upper;
        readonly int seed;

        public House(MapSource.Building building, LandUse land)
        {
            source = building;
            this.land = land;
            Outline = Polygon.Clockwise(MapSource.ToPoints(building.points));
            Frame = Polygon.SmallestBox(Outline);
            Front = FindFront();
            Doorway = building.FrontDoor;
            if (Front >= 0)
            {
                List<Panel> panels = Panels(Front, 0);
                Doorway = Middle(Front, panels[DoorPanel(panels)]);
            }

            Floor = land.SurfaceHeight(Doorway.x, Doorway.y);
            // Same footprint, same house, however the data is ordered.
            Vector2 centre = Polygon.Centre(Outline);
            seed = Mathf.RoundToInt(centre.x * 4f) * 73856093 ^ Mathf.RoundToInt(centre.y * 4f) * 19349663;

            float area = Mathf.Abs(Polygon.SignedArea(Outline)), yard = Front >= 0 && building.yard != null && Front < building.yard.Length ? building.yard[Front] : 0f;
            Floors = Mathf.Max(1, building.floors);
            bool isRectangle = area > 0.82f * Frame.Area, isShed = !string.IsNullOrEmpty(building.roof), isOld = !isShed && Floors == 1 && Chance(1) < building.oldLook, isHut = Floors == 1 && area < 22f && Chance(2) < 0.4f;
            Roof = isShed && isRectangle ? RoofKind.Shed : isOld && isRectangle && Frame.HalfWidth * 2f < WidestTiledRoof && Chance(3) < TiledRoofs ? RoofKind.Tiles : isShed || isOld || isHut ? RoofKind.Sheet : RoofKind.Flat;
            if (Roof != RoofKind.Flat) RoofPlan = RoofPlan.Find(Outline, Frame, IsHidden);

            front = Pick(isOld ? OldLooks : isShed || isHut ? BareLooks : NewLooks, 4);
            bool isPainted = front >= WallLook.White && front <= WallLook.Peach;
            sides = !isOld && Chance(5) < (isPainted ? 0.6f : 0.25f) ? Pick(BareLooks, 6) : front;
            bool isFlat = Roof == RoofKind.Flat, isSmooth = isFlat && front != WallLook.BrickWithColumns && front != WallLook.Brick;
            IsUnfinished = isFlat && Chance(7) < (isSmooth ? (Floors > 1 ? 0.28f : 0.1f) : 0.42f);
            upper = IsUnfinished && Floors > 1 ? Pick(UnfinishedLooks, 8) : front;

            // Never quite the same, otherwise the roofs of touching houses would lie in one plane.
            FloorHeight = Mathf.Max(isFlat ? 2.85f + 0.35f * Chance(9) : isShed ? (Floors > 1 ? 2.75f : 3.5f) : 2.35f + 0.25f * Chance(9), (HighestGround() + LowestEaves) / Floors);
            RoofTexture = isShed ? (building.roof == "blue sheet" ? AtlasExtra.BlueSheet : AtlasExtra.MetalSheet)
                : Roof == RoofKind.Tiles ? (Chance(10) < HandMadeTiles ? AtlasExtra.ClayTiles : AtlasExtra.OrangeTiles)
                : Roof == RoofKind.Sheet ? (Chance(10) < 0.6f ? AtlasExtra.MetalSheet : AtlasExtra.RustySheet)
                : Chance(10) < 0.5f ? AtlasExtra.ConcreteRoof : AtlasExtra.StainedRoof;
            Parapet = !isFlat || IsUnfinished ? 0f : Chance(11) < 0.3f ? 0.3f : 0.6f + 0.35f * Chance(12);
            HasBalcony = isFlat && !IsUnfinished && Floors > 1 && yard > 1.4f && Chance(13) < 0.35f;
            HasSlabs = isFlat && Front >= 0 && yard > 0.5f && Chance(14) < 0.7f;
            HasStairRoom = isFlat && !IsUnfinished && area > 50f && Chance(15) < (Floors > 1 ? 0.45f : 0.15f);
            HasTank = isFlat && Chance(16) < (Floors > 1 ? 0.5f : 0.15f);
            PlatformDepth = yard >= 0.6f && Chance(17) < (isOld ? 0.7f : 0.4f) ? Mathf.Min(yard, 0.95f) : 0f;
        }

        public bool IsOld => front <= WallLook.Limewash;
        /// <summary>Height of the land above the floor, usually a little less than 0.</summary>
        public float Ground(Vector2 spot) => land.GroundHeight(spot.x, spot.y) - Floor;
        /// <summary>Height of the flat roof or of the eaves above the floor.</summary>
        public float WallHeight => Floors * FloorHeight;
        /// <summary>The highest part of the walls and the roof.</summary>
        public float Top => Roof == RoofKind.Flat ? WallHeight + Parapet : WallHeight + (HasRidge ? 1f : 2f) * Frame.HalfWidth * Slope;
        /// <summary>Two slopes meet in the middle.</summary>
        public bool HasRidge => Roof == RoofKind.Tiles || Roof == RoofKind.Shed;
        /// <summary>The directions in which the roof falls, see RoofPlan.Slope.</summary>
        public float[] Slopes => HasRidge ? new[] { -1f, 1f } : new[] { LowSide };
        float Slope => Roof == RoofKind.Tiles ? TileSlope : Roof == RoofKind.Shed ? ShedSlope : SheetSlope;

        public Vector2 Start(int wall) => Outline[wall];
        public Vector2 End(int wall) => Outline[(wall + 1) % Outline.Count];
        public float Length(int wall) => (End(wall) - Start(wall)).magnitude;

        /// <summary>The direction that a wall faces.</summary>
        public Vector2 Outwards(int wall)
        {
            Vector2 along = (End(wall) - Start(wall)).normalized;
            return new Vector2(-along.y, along.x);
        }

        Vector2 Middle(int wall, Panel panel) => Vector2.Lerp(Start(wall), End(wall), (panel.From + panel.To) * 0.5f / Length(wall));

        /// <summary>Whether people can stand in front of the wall. Otherwise the next house is there.</summary>
        public bool FacesOpenSpace(int wall) => Openness(wall) == 1;
        bool IsHidden(int wall) => Openness(wall) == 0;
        int Openness(int wall) => source.open != null && source.open.Length == Outline.Count ? source.open[wall] : 1;

        public WallLook LookOf(int wall, int floor) => floor > 0 && IsUnfinished ? upper : wall == Front ? front : sides;

        /// <summary>Which way the sheet slopes down: towards the front if that is one of the long sides.</summary>
        public float LowSide => Front >= 0 && Vector2.Dot(Outwards(Front), Frame.Across) < 0f ? -1f : 1f;

        /// <summary>Height of the underside of the roof above the floor.</summary>
        public float RoofHeight(Vector2 spot)
        {
            if (Roof == RoofKind.Flat) return WallHeight;

            float across = Vector2.Dot(spot - Frame.Centre, Frame.Across);
            return WallHeight + (Frame.HalfWidth - (HasRidge ? Mathf.Abs(across) : LowSide * across)) * Slope;
        }

        /// <summary>Divides a wall so that doors and windows keep their size and the plaster runs on from one piece to the next.</summary>
        public List<Panel> Panels(int wall, int floor)
        {
            const float cell = BuildingAtlas.CellSize, widest = 3.45f, enoughForTwo = 4.5f;
            float length = Length(wall);
            bool isOpen = FacesOpenSpace(wall);
            // The next house hides the ground floor, but its roof may be lower than the upper floor.
            if (IsHidden(wall) && floor == 0) return new List<Panel> { new Panel { To = length, Width = cell } };
            if (length < ShortestWallWithOpenings) return new List<Panel> { new Panel { To = length, Width = length } };
            if (length < cell) return new List<Panel> { new Panel { To = length, Left = (cell - length) * 0.5f, Width = length, HasRoomForOpening = isOpen } };

            var panels = new List<Panel>();
            int count = Mathf.CeilToInt(length / widest);
            if (count == 2 && length < enoughForTwo)
            {
                float start = Mathf.Clamp((wall == Front ? DoorSpot(wall) : length * 0.5f) - cell * 0.5f, 0f, length - cell), rest = length - cell - start;
                if (start > 0f) panels.Add(new Panel { To = start, Width = start });
                panels.Add(new Panel { From = start, To = start + cell, Width = cell, HasRoomForOpening = isOpen });
                if (rest > 0f) panels.Add(new Panel { From = start + cell, To = length, Left = cell - rest, Width = rest });
                return panels;
            }

            for (int i = 0; i < count; i++) panels.Add(new Panel { From = length * i / count, To = length * (i + 1) / count, Width = cell, HasRoomForOpening = isOpen });
            return panels;
        }

        /// <summary>The piece of the front wall that has the door.</summary>
        public int DoorPanel(List<Panel> panels)
        {
            float spot = DoorSpot(Front), nearest = float.MaxValue;
            int best = 0;
            for (int i = 0; i < panels.Count; i++)
            {
                float away = Mathf.Abs((panels[i].From + panels[i].To) * 0.5f - spot);
                if (!panels[i].HasRoomForOpening || away >= nearest) continue;
                nearest = away;
                best = i;
            }

            return best;
        }

        /// <summary>The place of the door in a row of pieces, or -1.</summary>
        public int DoorIndex(int wall, int floor, List<Panel> panels) => wall == Front && (floor == 0 || floor == 1 && HasBalcony) ? DoorPanel(panels) : -1;

        /// <summary>Metres of an atlas cell that a storey shows.</summary>
        public float ShownOfCell => Roof == RoofKind.Flat ? BuildingAtlas.CellSize : Mathf.Min(BuildingAtlas.CellSize, FloorHeight);

        /// <summary>Every other whole piece is the other way round, otherwise the same stains would come back every 3 m. Both edges of a cell look the same.</summary>
        public static bool IsMirrored(Panel panel, int floor, int index, bool isDoor) => !isDoor && (index + floor) % 2 == 1 && panel.Width == BuildingAtlas.CellSize;

        /// <summary>The windows of one storey in one wall.</summary>
        public IEnumerable<Window> Windows(int wall, int floor)
        {
            List<Panel> panels = Panels(wall, floor);
            int door = DoorIndex(wall, floor, panels);
            Rect window = BuildingAtlas.Wall(LookOf(wall, floor), WallBay.Window);
            for (int i = 0; i < panels.Count; i++)
            {
                Rect shown = Texture(wall, floor, i, panels[i], i == door);
                if (shown.x != window.x || shown.y != window.y) continue;
                yield return new Window { Index = i, Panel = panels[i], IsMirrored = IsMirrored(panels[i], floor, i, false), Foot = floor * FloorHeight, Tall = FloorHeight, Shown = ShownOfCell };
            }
        }

        /// <summary>The cell of the atlas for a piece of wall. "index" is its place in the row of pieces.</summary>
        public Rect Texture(int wall, int floor, int index, Panel panel, bool isDoor)
        {
            // Share of a storey below the windows, and metres of earth that a wide door can stand in without looking buried.
            const float sill = 0.3f, threshold = 0.2f;
            WallLook look = LookOf(wall, floor);
            if (isDoor) return BuildingAtlas.Wall(look, WallBay.Door);

            float earth = floor == 0 ? Ground(Middle(wall, panel)) : 0f;
            if (!panel.HasRoomForOpening || earth > sill * FloorHeight) return BuildingAtlas.Wall(look, WallBay.Plain);

            float chance = Chance(100 + wall * 40 + floor * 20 + index);
            if (wall == Front && floor == 0 && !IsOld && earth < threshold)
            {
                if (look == WallLook.Cement && chance < 0.2f) return BuildingAtlas.Of(AtlasExtra.StoreDoor);
                if (look >= WallLook.White && chance < 0.12f) return BuildingAtlas.Of(AtlasExtra.Shutter);
            }

            float windows = wall == Front ? (IsOld ? 0.6f : 0.9f) : IsOld ? 0.15f : 0.3f;
            return BuildingAtlas.Wall(look, chance < 1f - windows ? WallBay.Plain : WallBay.Window);
        }

        /// <summary>Repeatable value from 0 up to 1. Each question about the house has its own number.</summary>
        public float Chance(int question)
        {
            unchecked
            {
                uint h = (uint)seed * 2654435761u ^ (uint)question * 1597334677u;
                h = (h ^ h >> 15) * 2246822519u;
                h = (h ^ h >> 13) * 3266489917u;
                return ((h ^ h >> 16) & 0xFFFFFF) / 16777216f;
            }
        }

        WallLook Pick((WallLook look, float share)[] looks, int question)
        {
            float left = Chance(question);
            foreach ((WallLook look, float share) in looks)
            {
                if (left < share) return look;
                left -= share;
            }

            return looks[looks.Length - 1].look;
        }

        float HighestGround()
        {
            float highest = float.MinValue;
            for (int wall = 0; wall < Outline.Count; wall++)
            {
                int pieces = Mathf.CeilToInt(Length(wall));
                for (int i = 0; i < pieces; i++) highest = Mathf.Max(highest, Ground(Vector2.Lerp(Start(wall), End(wall), (float)i / pieces)));
            }

            return highest;
        }

        /// <summary>The wall nearest to the door, or the longest wall in the open if the map knows no door.</summary>
        int FindFront()
        {
            int best = -1;
            float lowest = float.MaxValue;
            for (int wall = 0; wall < Outline.Count; wall++)
            {
                if (Length(wall) < ShortestWallWithOpenings || !FacesOpenSpace(wall)) continue;

                float score = HasDoor ? (Door - Start(wall) - (End(wall) - Start(wall)).normalized * DoorSpot(wall)).magnitude : -Length(wall);
                if (score >= lowest) continue;
                lowest = score;
                best = wall;
            }

            return best;
        }

        bool HasDoor => source.door != null && source.door.Length == 2;
        Vector2 Door => new Vector2(source.door[0], source.door[1]);

        /// <summary>Metres from the start of a wall to the point nearest to the door, or to its middle if the map knows no door.</summary>
        float DoorSpot(int wall)
        {
            float length = Length(wall);
            return HasDoor ? Mathf.Clamp(Vector2.Dot(Door - Start(wall), (End(wall) - Start(wall)).normalized), 0f, length) : length * 0.5f;
        }
    }
}
