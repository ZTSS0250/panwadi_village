using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>How a wall is built and painted. The first four belong to old low houses.</summary>
    enum WallLook
    {
        Mud, WhitewashedMud, OldBrick, Limewash,
        BrickWithColumns, Brick, Cement, StainedCement, GroovedCement, White, WhiteAndBlue, Apricot, Turquoise, Pink, Peach, WashedBrick
    }

    enum WallBay { Plain, Window, Door }

    enum AtlasExtra
    {
        ConcreteRoof, StainedRoof, ClayTiles, OrangeTiles, MetalSheet, RustySheet, StoneFoot, CementFoot,
        Platform, StoreDoor, RoofPoles, TankAndColumn, StoneAndEarth, Slab, StairRoom, Shutter,
        /// <summary>One quarter of StoneAndEarth.</summary>
        BlueSheet
    }

    /// <summary>Where walls, doors and roofs are in building_atlas.png. Keep in step with Tools/art/building-atlas.mjs.</summary>
    static class BuildingAtlas
    {
        /// <summary>Metres that one cell shows, both ways.</summary>
        public const float CellSize = 3f;

        const int CellsAcross = 8;
        // Keeps the neighbouring cells out of the picture when the texture is drawn small.
        const float Inset = 2f / 2048f;
        const float QuarterMargin = 0.05f;

        public static Rect Wall(WallLook look, WallBay bay) => Cell((int)look / 2, (int)look % 2 * 3 + (int)bay);

        public static Rect Of(AtlasExtra extra) => extra == AtlasExtra.BlueSheet ? Quarter(AtlasExtra.StoneAndEarth, 1, 0) : Cell((int)extra / 2, 6 + (int)extra % 2);

        /// <summary>Metres that the picture shows, both ways.</summary>
        public static float SizeOf(AtlasExtra extra) => extra == AtlasExtra.BlueSheet ? CellSize * 0.5f - 2f * QuarterMargin : CellSize;

        /// <summary>Part of a cell or of a quarter. All measures in metres, counted from its lower left corner.</summary>
        public static Rect Part(Rect picture, float left, float bottom, float width, float height)
        {
            const float perMetre = (1f / CellsAcross - Inset * 2f) / CellSize;
            return new Rect(picture.x + left * perMetre, picture.y + bottom * perMetre, width * perMetre, height * perMetre);
        }

        /// <summary>One quarter of a cell that holds four small pictures.</summary>
        public static Rect Quarter(AtlasExtra extra, int column, int row)
        {
            const float half = CellSize * 0.5f, shown = half - 2f * QuarterMargin;
            return Part(Of(extra), column * half + QuarterMargin, row * half + QuarterMargin, shown, shown);
        }

        static Rect Cell(int row, int column)
        {
            const float size = 1f / CellsAcross;
            return new Rect(column * size + Inset, 1f - (row + 1) * size + Inset, size - Inset * 2f, size - Inset * 2f);
        }
    }
}
