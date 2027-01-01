using System.Collections.Generic;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>
    /// Small painted temples as many villages of Malwa have them: a shrine below a curved tower, often with an open hall in front.
    /// They are inventions and show no real temple. Local +Z is the front with the door, and height 0 is the floor of the temple.
    /// </summary>
    sealed class TempleMesh
    {
        /// <summary>All sizes in metres.</summary>
        sealed class Plan
        {
            /// <summary>Which of the three paints in the atlas: A, B or C.</summary>
            public string Paint;
            /// <summary>Width and length of the platform that everything stands on. Keep in step with Tools/map/life.mjs.</summary>
            public float Width, Length;
            /// <summary>Width and length of the shrine, its walls, and the tower on top of them.</summary>
            public float Shrine, WallHeight, Tower;
            /// <summary>Layers of the tower, each with a row of small arches.</summary>
            public int Layers;
            public float HallWidth, HallLength, Stairs;
            /// <summary>0 for a roof of steps, -1 for a flat one.</summary>
            public float DomeRadius;
            /// <summary>So much light of the bulb in the hall arrives one metre away from it. With more, something close to it would turn white.</summary>
            public float HallLight;
        }

        /// <summary>The kind "wayside" is not in this list: it is so small that it stands on the platform around a tree.</summary>
        static readonly Dictionary<string, Plan> Plans = new Dictionary<string, Plan>
        {
            ["hall"] = new Plan { Paint = "A", Width = 5f, Length = 8.6f, Shrine = 2.86f, WallHeight = 2.9f, Tower = 4.4f, Layers = 15, HallWidth = 4.2f, HallLength = 4f, Stairs = 1.8f, HallLight = 1.9f },
            ["dome"] = new Plan { Paint = "B", Width = 6.4f, Length = 10.6f, Shrine = 3.4f, WallHeight = 3.1f, Tower = 5.6f, Layers = 18, HallWidth = 5.2f, HallLength = 5.2f, Stairs = 2.4f, DomeRadius = 1.95f, HallLight = 3.5f },
            ["porch"] = new Plan { Paint = "C", Width = 3.7f, Length = 5f, Shrine = 2.3f, WallHeight = 2.55f, Tower = 2.9f, Layers = 11, HallWidth = 2.7f, HallLength = 1.7f, Stairs = 1.4f, DomeRadius = -1f, HallLight = 1.6f }
        };

        public const string Wayside = "wayside";
        /// <summary>The floor of a temple is so far above the highest ground below it.</summary>
        public const float FloorHeight = 0.6f;

        const float PillarWidth = 0.34f, BeamBottom = 2.3f, BeamHeight = 0.28f, SlabHeight = 0.14f, Buried = 0.4f;
        // Each side of the shrine steps forward twice towards its middle. Shares of half its width.
        const float MiddleHalf = 0.3f, BesideHalf = 0.65f, MiddleOut = 0.11f, BesideOut = 0.055f;

        /// <summary>Everything painted, built or cast, drawn with temple_atlas.png.</summary>
        public readonly MeshBuffer Painted = new MeshBuffer();
        /// <summary>The flag, also with temple_atlas.png. The left edge of its picture is at the pole.</summary>
        public readonly MeshBuffer Flag = new MeshBuffer();
        /// <summary>Holy basil in its pot, with foliage.png.</summary>
        public readonly MeshBuffer Leaves = new MeshBuffer();
        /// <summary>Bulbs and oil lamps.</summary>
        public readonly MeshBuffer Glass = new MeshBuffer();
        /// <summary>Unity's light never stands right in the bulb, because there it would turn the ceiling or the floor white.</summary>
        public readonly List<NightLightBuilder.Lamp> Lamps = new List<NightLightBuilder.Lamp>();
        /// <summary>Upright blocks that stop the player and the camera.</summary>
        public readonly List<(List<Vector2> outline, float bottom, float top)> Blocks = new List<(List<Vector2>, float, float)>();
        /// <summary>Where birds like to sit.</summary>
        public readonly List<Vector3> Perches = new List<Vector3>();
        /// <summary>The bell at the entrance, or null.</summary>
        public Vector3? Bell { get; private set; }

        readonly TempleAtlas atlas;
        readonly Vector3 wind;

        /// <param name="drop">Metres from the floor down to the ground in front of the stairs.</param>
        /// <param name="depth">Metres from the floor down to the lowest ground beside the platform.</param>
        /// <param name="heading">Where the front looks, in degrees clockwise from north. All flags blow the same way.</param>
        public TempleMesh(TempleAtlas atlas, string kind, float drop, float depth, float heading)
        {
            const float windTowards = 118f;
            float angle = (windTowards - heading) * Mathf.Deg2Rad;
            this.atlas = atlas;
            wind = new Vector3(Mathf.Sin(angle), 0f, Mathf.Cos(angle));
            if (kind == Wayside) AppendWayside();
            else AppendTemple(Plans[kind], drop, depth);
        }

        /// <summary>Width and length of the ground that a temple covers without its stairs.</summary>
        public static Vector2 Size(string kind) => new Vector2(Plans[kind].Width, Plans[kind].Length);

        void AppendTemple(Plan plan, float drop, float depth)
        {
            float halfLength = plan.Length * 0.5f, half = plan.Shrine * 0.5f, back = plan.HallWidth < 3f ? 0.35f : 0.5f, shrineFront = -halfLength + back + plan.Shrine;
            var shrine = new Vector3(0f, 0f, shrineFront - half);
            string paint = plan.Paint;

            AppendPlatform(plan, depth);
            AppendStairs(plan.Stairs, halfLength, drop, depth);
            AppendShrineWalls(shrine, half, plan.WallHeight, paint);
            AppendInside(shrineFront + half * BesideOut, half);

            float cornice = half * 1.13f;
            AppendRim(shrine + Vector3.up * (plan.WallHeight - 0.02f), cornice, 0.09f, atlas[paint + "_line"], atlas[paint + "_paint"], true);
            AppendRim(shrine + Vector3.up * (plan.WallHeight + 0.07f), half * 1.06f, 0.1f, atlas[paint + "_band"], atlas[paint + "_paint"], false);
            Vector3 towerFoot = shrine + Vector3.up * (plan.WallHeight + 0.17f);
            float top = AppendTower(towerFoot, half * 0.97f, plan.Tower, plan.Layers, paint);
            AppendSign(shrine + new Vector3(0f, plan.WallHeight + 0.17f + plan.Tower * 0.2f, half * 0.9f), half * 0.62f, paint);
            AppendFlag(new Vector3(-half * 0.36f, top - 0.55f, shrine.z - half * 0.2f), 2.5f, 1.15f);

            AppendHall(plan, shrineFront + half * BesideOut);
            AppendPot(new Vector3(plan.Width * 0.5f - 0.42f, 0f, halfLength - 0.42f), paint);

            AddBlock(shrine.x, shrine.z, plan.Shrine * (1f + MiddleOut), plan.Shrine * (1f + MiddleOut), 0f, plan.WallHeight + 0.17f);
            foreach (float share in new[] { 0f, 0.4f, 0.75f })
            {
                float width = 2f * half * TowerWidth(share);
                AddBlock(shrine.x, shrine.z, width, width, towerFoot.y + plan.Tower * share, towerFoot.y + plan.Tower * (share + 0.36f));
            }
        }

        // ---------------------------------------------------------------- platform and stairs

        void AppendPlatform(Plan plan, float depth)
        {
            const float pictureWidth = 1.4f, pictureHeight = 0.75f, tiles = 1.6f, rim = 0.07f, over = 0.05f;
            Rect side = atlas[plan.Paint + "_plinth"], stone = atlas["marble"], line = atlas[plan.Paint + "_line"];
            float shown = Mathf.Min(pictureHeight, depth + 0.1f), bottom = depth + Buried;
            foreach ((Vector3 outward, float width, float away) in Sides(plan.Width, plan.Length))
            {
                Panels(outward * away - Vector3.up * shown, outward, width, shown, TempleAtlas.Piece(side, 0f, 1f - shown / pictureHeight, 1f, shown / pictureHeight), pictureWidth);
                if (bottom > shown) Panels(outward * away - Vector3.up * bottom, outward, width, bottom - shown, line, pictureWidth);
            }

            // A stone edge around the tiles.
            float outerWidth = plan.Width + 2f * over, outerLength = plan.Length + 2f * over;
            Box(new Vector3(0f, -rim, 0f), outerWidth, rim, outerLength, stone, null, stone);
            const float edge = 0.22f;
            Ground(new Vector3(0f, 0f, (outerLength - edge) * 0.5f), outerWidth, edge, stone);
            Ground(new Vector3(0f, 0f, -(outerLength - edge) * 0.5f), outerWidth, edge, stone);
            Ground(new Vector3((outerWidth - edge) * 0.5f, 0f, 0f), edge, outerLength - 2f * edge, stone);
            Ground(new Vector3(-(outerWidth - edge) * 0.5f, 0f, 0f), edge, outerLength - 2f * edge, stone);
            float tiledWidth = outerWidth - 2f * edge, tiledLength = outerLength - 2f * edge;
            int across = Mathf.Max(1, Mathf.RoundToInt(tiledWidth / tiles)), along = Mathf.Max(1, Mathf.RoundToInt(tiledLength / tiles));
            for (int i = 0; i < across; i++)
            {
                for (int k = 0; k < along; k++)
                {
                    float width = tiledWidth / across, length = tiledLength / along;
                    Ground(new Vector3((i + 0.5f) * width - tiledWidth * 0.5f, 0f, (k + 0.5f) * length - tiledLength * 0.5f), width, length, atlas["floor"]);
                }
            }

            AddBlock(0f, 0f, outerWidth, outerLength, -bottom, 0f);
        }

        void AppendStairs(float width, float front, float drop, float depth)
        {
            const float rise = 0.17f, tread = 0.3f;
            int steps = Mathf.Max(1, Mathf.CeilToInt(drop / rise));
            float bottom = -Mathf.Max(drop, depth) - Buried;
            for (int i = 1; i < steps; i++)
            {
                // Each step is a block that reaches back below the one above it.
                float top = -drop * i / steps, length = tread * i;
                var foot = new Vector3(0f, bottom, front + 0.05f + length * 0.5f);
                Box(foot, width, top - bottom, length, atlas["marble"], atlas["marble"], null);
                AddBlock(0f, foot.z, width, length, bottom, top);
            }
        }

        // ---------------------------------------------------------------- shrine and tower

        /// <summary>Corners of one side of the shrine from left to right, as seen from outside.</summary>
        static Vector3[] SideOf(Vector3 centre, float half, int side, bool isDoor = false)
        {
            float angle = side * -90f * Mathf.Deg2Rad;
            var outward = new Vector3(Mathf.Sin(angle), 0f, Mathf.Cos(angle));
            Vector3 right = RightOf(outward);
            float[] across = isDoor ? new[] { -1f, -BesideHalf, -BesideHalf, BesideHalf, BesideHalf, 1f } : new[] { -1f, -BesideHalf, -BesideHalf, -MiddleHalf, -MiddleHalf, MiddleHalf, MiddleHalf, BesideHalf, BesideHalf, 1f };
            float[] away = isDoor ? new[] { 0f, 0f, BesideOut, BesideOut, 0f, 0f } : new[] { 0f, 0f, BesideOut, BesideOut, MiddleOut, MiddleOut, BesideOut, BesideOut, 0f, 0f };
            var corners = new Vector3[across.Length];
            for (int i = 0; i < corners.Length; i++) corners[i] = centre + right * (across[i] * half) + outward * ((1f + away[i]) * half);
            return corners;
        }

        void AppendShrineWalls(Vector3 centre, float half, float height, string paint)
        {
            Rect wall = atlas[paint + "_wall"], niche = atlas[paint + "_niche"], edge = TempleAtlas.Piece(wall, 0f, 0f, 0.08f, 1f);
            Vector3 up = Vector3.up * height;
            for (int side = 0; side < 4; side++)
            {
                Vector3[] corners = SideOf(centre, half, side, side == 0);
                for (int i = 0; i + 1 < corners.Length; i++)
                {
                    bool isMiddle = i == (corners.Length - 2) / 2;
                    if (side == 0 && isMiddle) AppendDoorWall(corners[i], corners[i + 1], height, wall);
                    else Painted.AddQuad(corners[i], corners[i] + up, corners[i + 1] + up, corners[i + 1], i % 2 == 1 ? edge : isMiddle ? niche : wall);
                }
            }
        }

        const float DoorWidth = 0.94f, DoorHeight = 1.95f, DoorThickness = 0.28f;

        /// <summary>The wall around the door, a marble frame, a painted sign and a garland of marigolds.</summary>
        void AppendDoorWall(Vector3 left, Vector3 right, float height, Rect wall)
        {
            Vector3 middle = (left + right) * 0.5f, outward = Vector3.forward, across = RightOf(outward);
            float beside = ((right - left).magnitude - DoorWidth) * 0.5f, share = DoorHeight / height;
            Panel(left + across * (beside * 0.5f), outward, beside, height, wall);
            Panel(right - across * (beside * 0.5f), outward, beside, height, wall);
            Panel(middle + Vector3.up * DoorHeight, outward, DoorWidth, height - DoorHeight, TempleAtlas.Piece(wall, 0.2f, share, 0.6f, 1f - share));

            const float frame = 0.11f, thick = 0.05f;
            foreach (float side in new[] { -1f, 1f }) Box(middle + across * (side * (DoorWidth + frame) * 0.5f), frame, DoorHeight, thick * 2f, atlas["marble"], null, null);
            Box(middle + Vector3.up * DoorHeight, DoorWidth + 2f * frame, frame, thick * 2f, atlas["marble"], atlas["marble"], atlas["marble"]);
            Panel(middle + outward * 0.06f + Vector3.up * (DoorHeight + frame + 0.05f), outward, 0.36f, 0.32f, atlas["om"]);

            const int flowers = 17;
            for (int i = 0; i < flowers; i++)
            {
                float t = i / (flowers - 1f) * 2f - 1f, sag = 0.2f * (1f - Mathf.Pow(Mathf.Abs(Mathf.Abs(t) * 2f - 1f), 2f)) + (Mathf.Abs(t) > 0.97f ? 0.02f : 0f);
                Blossom(middle + across * (t * (DoorWidth * 0.5f + frame)) + outward * 0.085f + Vector3.up * (DoorHeight + frame * 0.5f - sag), 0.036f, i % 2 == 0 ? atlas["A_band"] : atlas["C_band"]);
            }
        }

        /// <summary>What one sees through the open door. Nobody can go in.</summary>
        void AppendInside(float doorway, float half)
        {
            const float halfRoom = 0.72f, height = 2.15f, godWidth = 1.3f, godHeight = 1.7f;
            float front = doorway - DoorThickness, back = Mathf.Max(doorway - 1.55f, doorway - half * 1.75f), length = front - back;
            Rect tiles = atlas["tiles"], white = atlas["white"];

            // The thickness of the wall.
            foreach (float side in new[] { -1f, 1f })
            {
                Panel(new Vector3(side * DoorWidth * 0.5f, 0f, doorway - DoorThickness * 0.5f), Vector3.right * -side, DoorThickness, DoorHeight, white);
                Panel(new Vector3(side * (halfRoom + DoorWidth * 0.5f) * 0.5f, 0f, front), Vector3.forward * -1f, halfRoom - DoorWidth * 0.5f, height, tiles);
                Panels(new Vector3(side * halfRoom, 0f, (front + back) * 0.5f), Vector3.right * -side, length, height, tiles, 0.8f);
            }

            Ceiling(new Vector3(0f, DoorHeight, doorway - DoorThickness * 0.5f), DoorWidth, DoorThickness, white);
            Ceiling(new Vector3(0f, height, (front + back) * 0.5f), halfRoom * 2f, length, white);
            Panel(new Vector3(0f, DoorHeight, front), Vector3.forward * -1f, DoorWidth, height - DoorHeight, white);
            Ground(new Vector3(0f, 0.005f, doorway - DoorThickness * 0.5f), DoorWidth, DoorThickness, atlas["marble"]);
            Ground(new Vector3(0f, 0.005f, (front + back) * 0.5f), halfRoom * 2f, length, atlas["marble"]);

            // The figure on a low marble table against the back wall.
            Panel(new Vector3(0f, 0f, back), Vector3.forward, halfRoom * 2f, height, tiles);
            Panel(new Vector3(0f, 0.28f, back + 0.02f), Vector3.forward, godWidth, godHeight, atlas["god"]);
            Box(new Vector3(0f, 0f, back + 0.2f), godWidth, 0.28f, 0.4f, atlas["marble"], atlas["marble"], null);
            foreach (float side in new[] { -0.42f, 0.42f })
            {
                var lamp = new Vector3(side, 0.28f, back + 0.26f);
                Round(lamp, atlas["brass"], 8, (0.055f, 0f), (0.02f, 0.03f), (0.018f, 0.1f), (0.06f, 0.13f), (0.05f, 0.14f), (0f, 0.135f));
                Glass.AddBox(lamp + Vector3.up * 0.165f, Vector3.right * 0.009f, Vector3.up * 0.024f, Vector3.forward * 0.009f);
            }

            var bulb = new Vector3(0f, height - 0.16f, front - 0.25f);
            Glass.AddBox(bulb, Vector3.right * 0.03f, Vector3.up * 0.045f, Vector3.forward * 0.03f);
            Lamps.Add(new NightLightBuilder.Lamp(bulb, 3.4f, new Vector3(0f, height - 0.65f, Mathf.Lerp(back, front, 0.6f)), 0.5f));
        }

        /// <summary>A ledge that follows the steps in the walls.</summary>
        void AppendRim(Vector3 centre, float half, float height, Rect side, Rect top, bool isOpenBelow)
        {
            Vector3 up = Vector3.up * height;
            for (int i = 0; i < 4; i++)
            {
                Vector3[] corners = SideOf(centre, half, i);
                for (int k = 0; k + 1 < corners.Length; k++)
                {
                    Painted.AddQuad(corners[k], corners[k] + up, corners[k + 1] + up, corners[k + 1], side);
                    // The upper side, as a fan from the middle.
                    int first = Painted.AddVertex(centre + up, Vector3.up, top.center);
                    Painted.AddVertex(corners[k + 1] + up, Vector3.up, new Vector2(top.xMax, top.yMin));
                    Painted.AddVertex(corners[k] + up, Vector3.up, new Vector2(top.xMin, top.yMin));
                    Painted.AddTriangle(first, first + 1, first + 2);
                    if (!isOpenBelow) continue;

                    first = Painted.AddVertex(centre, Vector3.down, side.center);
                    Painted.AddVertex(corners[k], Vector3.down, new Vector2(side.xMin, side.yMin));
                    Painted.AddVertex(corners[k + 1], Vector3.down, new Vector2(side.xMax, side.yMin));
                    Painted.AddTriangle(first, first + 1, first + 2);
                }
            }
        }

        /// <summary>Width of the tower at a share of its height. It leans in ever more towards the top.</summary>
        static float TowerWidth(float share) => 1f - 0.66f * Mathf.Pow(share, 1.9f);

        /// <summary>The curved tower with the ribbed stone, the golden pot and its tip. Returns the height of its top.</summary>
        float AppendTower(Vector3 foot, float half, float height, int layers, string paint)
        {
            const int layersInPicture = 10;
            Rect middle = atlas[paint + "_middle"], beside = atlas[paint + "_side"];

            // The layers get lower towards the top.
            var levels = new float[layers + 1];
            for (int i = 0; i < layers; i++) levels[i + 1] = levels[i] + 0.55f + 0.45f * TowerWidth((float)i / layers);
            for (int i = 0; i <= layers; i++) levels[i] /= levels[layers];

            for (int side = 0; side < 4; side++)
            {
                float angle = side * -90f * Mathf.Deg2Rad;
                var outward = new Vector3(Mathf.Sin(angle), 0f, Mathf.Cos(angle));
                for (int layer = 0; layer < layers; layer++)
                {
                    float low = levels[layer], high = levels[layer + 1];
                    Vector3[] below = SideOf(foot + Vector3.up * (low * height), half * TowerWidth(low), side), above = SideOf(foot + Vector3.up * (high * height), half * TowerWidth(high), side);
                    Vector3 lean = Vector3.up * (half * (TowerWidth(low) - TowerWidth(high)) / ((high - low) * height));
                    for (int i = 0; i + 1 < below.Length; i++)
                    {
                        Rect picture = TempleAtlas.Piece(i == 4 ? middle : beside, 0f, (float)(layer % layersInPicture) / layersInPicture, i % 2 == 1 ? 0.12f : 1f, 1f / layersInPicture);
                        // Rounded: the parts beside the middle look a little outwards.
                        Vector3 normal = i % 2 == 1 ? Vector3.Cross(above[i] - below[i], below[i + 1] - below[i]).normalized : (outward + lean).normalized;
                        int first = Painted.AddVertex(below[i], normal, new Vector2(picture.xMin, picture.yMin));
                        Painted.AddVertex(above[i], normal, new Vector2(picture.xMin, picture.yMax));
                        Painted.AddVertex(above[i + 1], normal, new Vector2(picture.xMax, picture.yMax));
                        Painted.AddVertex(below[i + 1], normal, new Vector2(picture.xMax, picture.yMin));
                        Painted.AddTriangle(first, first + 1, first + 2);
                        Painted.AddTriangle(first, first + 2, first + 3);
                    }
                }
            }

            float narrow = half * TowerWidth(1f);
            Vector3 top = foot + Vector3.up * height;
            AppendRim(top, narrow * 1.12f, narrow * 0.2f, atlas[paint + "_line"], atlas[paint + "_paint"], false);
            top += Vector3.up * (narrow * 0.2f);
            Round(top, atlas[paint + "_paint"], 12, (narrow * 0.72f, 0f), (narrow * 0.66f, narrow * 0.3f));
            top += Vector3.up * (narrow * 0.28f);
            Round(top, atlas["cushion"], 16, (narrow * 0.7f, 0f), (narrow * 1.12f, narrow * 0.14f), (narrow * 1.24f, narrow * 0.36f), (narrow * 1.12f, narrow * 0.58f), (narrow * 0.7f, narrow * 0.72f), (0f, narrow * 0.76f));
            top += Vector3.up * (narrow * 0.74f);
            Perches.Add(top + new Vector3(narrow, -narrow * 0.12f, 0f));
            AppendFinial(top, narrow * 1.6f);
            return top.y;
        }

        /// <summary>The golden pot with a coconut on top.</summary>
        void AppendFinial(Vector3 foot, float height)
        {
            var profile = new (float radius, float height)[] { (0.3f, 0f), (0.16f, 0.06f), (0.13f, 0.1f), (0.3f, 0.2f), (0.37f, 0.33f), (0.3f, 0.47f), (0.12f, 0.55f), (0.2f, 0.6f), (0.08f, 0.65f), (0.11f, 0.74f), (0.07f, 0.86f), (0f, 1f) };
            for (int i = 0; i < profile.Length; i++) profile[i] = (profile[i].radius * height, profile[i].height * height);
            Round(foot, atlas["gold"], 10, profile);
        }

        /// <summary>The painted panel on the front of the tower.</summary>
        void AppendSign(Vector3 foot, float width, string paint)
        {
            float height = width * 0.89f, thick = width * 0.5f;
            Box(foot - Vector3.forward * (thick * 0.5f), width * 1.12f, height * 1.1f, thick, atlas[paint + "_band"], atlas[paint + "_paint"], atlas[paint + "_line"]);
            Panel(foot + new Vector3(0f, height * 0.05f, 0.012f), Vector3.forward, width, height, atlas["om"]);
        }

        /// <summary>A pole with a saffron flag.</summary>
        void AppendFlag(Vector3 foot, float height, float length)
        {
            const float pole = 0.018f, picture = 1.1f / 0.7f;
            const int pieces = 7;
            Painted.AddBox(foot + Vector3.up * (height * 0.5f), Vector3.right * pole, Vector3.up * (height * 0.5f), Vector3.forward * pole);
            // The box has the pictures of a concrete block on it: shrink them into the dark part of the atlas.
            Rect dark = atlas["dark"];
            for (int i = Painted.Uvs.Count - 24; i < Painted.Uvs.Count; i++) Painted.Uvs[i] = dark.center;

            Rect cloth = atlas["flag"];
            Vector3 across = Vector3.Cross(Vector3.up, wind);
            float tall = length / picture;
            foreach (bool isBack in new[] { false, true })
            {
                int first = Flag.Vertices.Count;
                for (int i = 0; i <= pieces; i++)
                {
                    float t = (float)i / pieces, sway = Mathf.Sin(t * 5.5f) * 0.09f * length * t, half = tall * 0.5f * (1f - 0.62f * t);
                    Vector3 spot = foot + Vector3.up * (height - 0.04f - tall * 0.5f - 0.13f * t * length) + wind * (t * length * 0.97f) + across * sway;
                    Vector3 normal = (across - wind * (Mathf.Cos(t * 5.5f) * 0.5f)).normalized * (isBack ? 1f : -1f);
                    Flag.AddVertex(spot - Vector3.up * half, normal, new Vector2(cloth.xMin + cloth.width * t, cloth.center.y - cloth.height * half / tall));
                    Flag.AddVertex(spot + Vector3.up * half, normal, new Vector2(cloth.xMin + cloth.width * t, cloth.center.y + cloth.height * half / tall));
                }

                for (int i = 0; i < pieces; i++)
                {
                    int a = first + i * 2;
                    if (isBack)
                    {
                        Flag.AddTriangle(a, a + 1, a + 3);
                        Flag.AddTriangle(a, a + 3, a + 2);
                    }
                    else
                    {
                        Flag.AddTriangle(a, a + 3, a + 1);
                        Flag.AddTriangle(a, a + 2, a + 3);
                    }
                }
            }
        }

        // ---------------------------------------------------------------- hall

        void AppendHall(Plan plan, float back)
        {
            const float inset = PillarWidth * 0.5f, over = 0.36f, seat = 0.46f, seatWidth = 0.3f;
            string paint = plan.Paint;
            Rect band = atlas[paint + "_band"], line = atlas[paint + "_line"], plain = atlas[paint + "_paint"], white = atlas["white"];
            float half = plan.HallWidth * 0.5f, front = back + plan.HallLength, rows = plan.HallLength > 3f ? 3 : 1;
            for (int row = 0; row < rows; row++)
            {
                float z = Mathf.Lerp(front - inset, back + inset, rows > 1 ? row / (rows - 1f) : 0f);
                foreach (float side in new[] { -1f, 1f }) AppendPillar(new Vector3(side * (half - inset), 0f, z), paint);
            }

            // Low walls to sit on, at both sides.
            if (rows > 1)
            {
                foreach (float side in new[] { -1f, 1f })
                {
                    var foot = new Vector3(side * (half - inset), 0f, (front + back) * 0.5f);
                    Box(foot, seatWidth, seat, plan.HallLength - PillarWidth, atlas[paint + "_plinth"], atlas["marble"], null, 1.4f);
                    AddBlock(foot.x, foot.z, seatWidth, plan.HallLength - PillarWidth, 0f, seat);
                }
            }

            // Beams, the slab and its edge.
            foreach (float side in new[] { -1f, 1f }) Box(new Vector3(side * (half - inset), BeamBottom, (front + back) * 0.5f), PillarWidth * 0.8f, BeamHeight, plan.HallLength, band, null, white);
            Box(new Vector3(0f, BeamBottom, front - inset), plan.HallWidth, BeamHeight, PillarWidth * 0.8f, band, null, white);
            float slab = BeamBottom + BeamHeight, slabWidth = plan.HallWidth + 2f * over, slabLength = plan.HallLength + over;
            var middle = new Vector3(0f, slab, back + slabLength * 0.5f);
            Box(middle, slabWidth, SlabHeight, slabLength, line, plain, white);
            float roof = slab + SlabHeight;
            AddBlock(0f, middle.z, slabWidth, slabLength, slab, roof);

            var centre = new Vector3(0f, roof, (front + back) * 0.5f);
            if (plan.DomeRadius < 0f)
            {
                // A low wall around the flat roof, higher in front, with a painted sign.
                Box(new Vector3(0f, roof, front + over * 0.4f), slabWidth * 0.94f, 0.34f, 0.1f, band, plain, null);
                foreach (float side in new[] { -1f, 1f }) Box(new Vector3(side * slabWidth * 0.45f, roof, middle.z), 0.1f, 0.24f, slabLength * 0.9f, plain, band, null);
                Box(new Vector3(0f, roof, front + over * 0.45f), 0.72f, 0.66f, 0.12f, line, plain, null);
                Panel(new Vector3(0f, roof + 0.05f, front + over * 0.45f + 0.07f), Vector3.forward, 0.62f, 0.55f, atlas["om"]);
            }
            else if (plan.DomeRadius > 0f)
            {
                float radius = plan.DomeRadius;
                Box(centre, plan.HallWidth * 0.94f, 0.22f, plan.HallLength * 0.94f, band, plain, null);
                Round(centre + Vector3.up * 0.22f, line, 24, (radius * 1.08f, 0f), (radius * 1.08f, 0.16f), (radius * 0.98f, 0.18f));
                var profile = new (float radius, float height)[8];
                for (int i = 0; i < profile.Length; i++)
                {
                    float angle = i / (profile.Length - 1f) * 0.47f * Mathf.PI;
                    profile[i] = (Mathf.Cos(angle) * radius, Mathf.Sin(angle) * radius * 0.78f);
                }

                Round(centre + Vector3.up * 0.38f, plain, 24, profile);
                float top = roof + 0.38f + radius * 0.77f;
                Round(new Vector3(0f, top - 0.04f, centre.z), atlas["cushion"], 16, (0.22f, 0f), (0.36f, 0.06f), (0.4f, 0.14f), (0.34f, 0.22f), (0.2f, 0.26f), (0f, 0.27f));
                AppendFinial(new Vector3(0f, top + 0.22f, centre.z), 0.7f);
                Perches.Add(new Vector3(0f, top + 0.23f, centre.z + 0.25f));
                AddBlock(0f, centre.z, radius * 1.5f, radius * 1.5f, roof, top - 0.3f);
            }
            else
            {
                const int steps = 5;
                const float rise = 0.21f;
                float width = plan.HallWidth * 0.96f, length = plan.HallLength * 0.96f;
                for (int i = 0; i < steps; i++)
                {
                    float share = 1f - i * 0.185f;
                    Box(centre + Vector3.up * (i * rise), width * share, rise, length * share, i % 2 == 0 ? band : plain, i % 2 == 0 ? plain : line, null);
                }

                float top = roof + steps * rise;
                Round(new Vector3(0f, top - 0.01f, centre.z), atlas["cushion"], 16, (0.24f, 0f), (0.38f, 0.06f), (0.42f, 0.15f), (0.36f, 0.24f), (0.22f, 0.29f), (0f, 0.3f));
                AppendFinial(new Vector3(0f, top + 0.27f, centre.z), 0.7f);
                Perches.Add(new Vector3(0f, top + 0.28f, centre.z + 0.25f));
                AddBlock(0f, centre.z, width * 0.7f, length * 0.7f, roof, top);
            }

            AppendBell(new Vector3(0f, BeamBottom, front - inset));
            var bulb = new Vector3(0f, slab - 0.08f, centre.z + 0.4f);
            Glass.AddBox(bulb, Vector3.right * 0.034f, Vector3.up * 0.05f, Vector3.forward * 0.034f);
            // Below the ceiling, people would walk right through the light and turn white. So it stands inside the roof, and where the hall is too short for that, in front of the roof.
            var light = new Vector3(0f, slab + SlabHeight * 0.5f, rows > 1 ? centre.z : front + 1.5f);
            Lamps.Add(new NightLightBuilder.Lamp(bulb, rows > 1 ? 7.5f : 5f, light, plan.HallLight));

            // A steel box for gifts beside the door.
            var box = new Vector3(DoorWidth * 0.5f + 0.34f, 0f, back + 0.18f);
            Box(box, 0.3f, 0.5f, 0.24f, atlas["red"], atlas["red"], null);
            Panel(box + new Vector3(0f, 0.22f, 0.125f), Vector3.forward, 0.16f, 0.14f, atlas["om"]);
            AddBlock(box.x, box.z, 0.3f, 0.24f, 0f, 0.5f);
        }

        void AppendPillar(Vector3 foot, string paint)
        {
            const float height = BeamBottom;
            Box(foot, PillarWidth * 0.86f, height, PillarWidth * 0.86f, atlas[paint + "_pillar"], null, null);
            Box(foot, PillarWidth * 1.22f, 0.16f, PillarWidth * 1.22f, atlas[paint + "_line"], atlas["marble"], null);
            Box(foot + Vector3.up * (height - 0.13f), PillarWidth * 1.3f, 0.13f, PillarWidth * 1.3f, atlas[paint + "_line"], null, atlas[paint + "_line"]);
            AddBlock(foot.x, foot.z, PillarWidth, PillarWidth, 0f, height);
        }

        /// <summary>A brass bell below a beam, just above the heads of people.</summary>
        void AppendBell(Vector3 beam)
        {
            const float height = 0.2f;
            Vector3 foot = beam - Vector3.up * (height + 0.05f);
            Round(foot, atlas["brass"], 12, (0.112f, 0f), (0.105f, 0.02f), (0.082f, 0.06f), (0.07f, 0.12f), (0.055f, 0.165f), (0.02f, 0.185f), (0.012f, height + 0.05f));
            Round(foot + Vector3.up * 0.002f, atlas["brass"], 12, (0f, 0.1f), (0.098f, 0f));
            Round(foot - Vector3.up * 0.03f, atlas["brass"], 6, (0f, 0f), (0.018f, 0.012f), (0.018f, 0.028f), (0.005f, 0.045f), (0.005f, 0.1f));
            Bell = foot;
        }

        /// <summary>A pot of holy basil on a painted stand.</summary>
        void AppendPot(Vector3 foot, string paint)
        {
            const float width = 0.46f, height = 0.72f;
            Box(foot, width, height, width, atlas[paint + "_plinth"], null, null);
            Box(foot + Vector3.up * height, width * 1.22f, 0.07f, width * 1.22f, atlas[paint + "_line"], atlas[paint + "_paint"], atlas[paint + "_line"]);
            Box(foot + Vector3.up * (height + 0.07f), width * 0.8f, 0.1f, width * 0.8f, atlas[paint + "_band"], atlas["dark"], null);
            for (int i = 0; i < 5; i++) TreeMesh.AppendTwig(Leaves, foot + Vector3.up * (height + 0.15f), i * 72f, 0.5f);
            AddBlock(foot.x, foot.z, width * 1.1f, width * 1.1f, 0f, height + 0.17f);
        }

        // ---------------------------------------------------------------- wayside shrine

        /// <summary>A little house for three vermilion stones, on the platform of a tree.</summary>
        void AppendWayside()
        {
            const float width = 0.92f, length = 0.74f, height = 0.86f, opening = 0.56f, openingHeight = 0.62f, thick = 0.12f, sill = 0.1f, halfLength = length * 0.5f;
            Rect wall = atlas["A_paint"], band = atlas["A_band"], line = atlas["A_line"], inside = atlas["red"];
            Panel(new Vector3(0f, 0f, -halfLength), -Vector3.forward, width, height, wall);
            foreach (float side in new[] { -1f, 1f })
            {
                Panel(new Vector3(side * width * 0.5f, 0f, 0f), Vector3.right * side, length, height, wall);
                Panel(new Vector3(side * (width + opening) * 0.25f, 0f, halfLength), Vector3.forward, (width - opening) * 0.5f, height, band);
                Panel(new Vector3(side * opening * 0.5f, sill, thick * 0.5f), Vector3.right * -side, length - thick, openingHeight, inside);
            }

            Panel(new Vector3(0f, 0f, halfLength), Vector3.forward, opening, sill, band);
            Panel(new Vector3(0f, sill + openingHeight, halfLength), Vector3.forward, opening, height - sill - openingHeight, line);
            Panel(new Vector3(0f, sill, -halfLength + thick), Vector3.forward, opening, openingHeight, inside);
            Ground(new Vector3(0f, sill, thick * 0.5f), opening, length - thick, atlas["marble"]);
            Ceiling(new Vector3(0f, sill + openingHeight, thick * 0.5f), opening, length - thick, inside);
            foreach ((float x, float tall) in new[] { (-0.16f, 0.26f), (0.01f, 0.4f), (0.17f, 0.22f) })
            {
                float radius = tall * 0.27f;
                Round(new Vector3(x, sill, 0.02f), atlas["vermilion"], 8, (radius, 0f), (radius * 1.04f, tall * 0.4f), (radius * 0.86f, tall * 0.72f), (radius * 0.5f, tall * 0.94f), (0f, tall));
            }

            var lamp = new Vector3(0.02f, sill, halfLength - 0.1f);
            Round(lamp, atlas["brass"], 8, (0.03f, 0f), (0.05f, 0.025f), (0.04f, 0.03f), (0f, 0.02f));
            Glass.AddBox(lamp + Vector3.up * 0.05f, Vector3.right * 0.008f, Vector3.up * 0.022f, Vector3.forward * 0.008f);
            Lamps.Add(new NightLightBuilder.Lamp(lamp + new Vector3(0f, 0.12f, 0.16f), 2.6f, new Vector3(0f, 0.4f, halfLength + 0.35f), 0.2f));

            Box(new Vector3(0f, height, 0f), width * 1.2f, 0.07f, length * 1.24f, line, atlas["A_paint"], line);
            float top = AppendTower(new Vector3(0f, height + 0.07f, 0f), length * 0.5f, 0.85f, 5, "A");
            AppendFlag(new Vector3(-width * 0.5f - 0.06f, 0f, -halfLength + 0.1f), top + 0.9f, 0.62f);
            AddBlock(0f, 0f, width, length, 0f, top);
        }

        // ---------------------------------------------------------------- simple shapes

        static Vector3 RightOf(Vector3 outward) => new Vector3(-outward.z, 0f, outward.x);

        /// <summary>The four directions, each with the width of that side of a box and its distance from the middle.</summary>
        static IEnumerable<(Vector3 outward, float width, float away)> Sides(float width, float length)
        {
            yield return (Vector3.forward, width, length * 0.5f);
            yield return (-Vector3.forward, width, length * 0.5f);
            yield return (Vector3.right, length, width * 0.5f);
            yield return (-Vector3.right, length, width * 0.5f);
        }

        /// <summary>Upright picture that looks "outward". The foot is the middle of its lower edge.</summary>
        void Panel(Vector3 foot, Vector3 outward, float width, float height, Rect picture)
        {
            Vector3 right = RightOf(outward) * (width * 0.5f), up = Vector3.up * height;
            Painted.AddQuad(foot - right, foot - right + up, foot + right + up, foot + right, picture);
        }

        /// <summary>The same picture several times side by side, each about so many metres wide.</summary>
        void Panels(Vector3 foot, Vector3 outward, float width, float height, Rect picture, float pictureWidth)
        {
            int pieces = Mathf.Max(1, Mathf.RoundToInt(width / pictureWidth));
            Vector3 right = RightOf(outward) * (width / pieces);
            for (int i = 0; i < pieces; i++) Panel(foot + right * (i - (pieces - 1) * 0.5f), outward, width / pieces, height, picture);
        }

        /// <summary>Lies level and is seen from above.</summary>
        void Ground(Vector3 centre, float width, float length, Rect picture)
        {
            Vector3 right = Vector3.right * (width * 0.5f), forward = Vector3.forward * (length * 0.5f);
            Painted.AddQuad(centre - right - forward, centre - right + forward, centre + right + forward, centre + right - forward, picture);
        }

        /// <summary>Lies level and is seen from below.</summary>
        void Ceiling(Vector3 centre, float width, float length, Rect picture)
        {
            Vector3 right = Vector3.right * (width * 0.5f), forward = Vector3.forward * (length * 0.5f);
            Painted.AddQuad(centre + right - forward, centre + right + forward, centre - right + forward, centre - right - forward, picture);
        }

        /// <summary>The foot is the middle of the lower side. Without a picture, the upper or the lower side stays open.</summary>
        void Box(Vector3 foot, float width, float height, float length, Rect side, Rect? top, Rect? bottom, float pictureWidth = 1000f)
        {
            foreach ((Vector3 outward, float across, float away) in Sides(width, length)) Panels(foot + outward * away, outward, across, height, side, pictureWidth);
            if (top.HasValue) Ground(foot + Vector3.up * height, width, length, top.Value);
            if (bottom.HasValue) Ceiling(foot, width, length, bottom.Value);
        }

        /// <summary>Round about an upright line. The profile lists radius and height, from the bottom to the top.</summary>
        void Round(Vector3 foot, Rect picture, int sides, params (float radius, float height)[] profile)
        {
            int first = Painted.Vertices.Count, last = profile.Length - 1;
            float longest = 0f;
            for (int i = 1; i <= last; i++) longest += Length(i);
            for (int side = 0; side <= sides; side++)
            {
                float angle = side * 2f * Mathf.PI / sides, along = 0f;
                var outward = new Vector3(Mathf.Sin(angle), 0f, Mathf.Cos(angle));
                for (int i = 0; i <= last; i++)
                {
                    if (i > 0) along += Length(i);
                    (float radius, float height) before = profile[Mathf.Max(0, i - 1)], after = profile[Mathf.Min(last, i + 1)];
                    Vector3 normal = (outward * (after.height - before.height) + Vector3.up * (before.radius - after.radius)).normalized;
                    Painted.AddVertex(foot + outward * profile[i].radius + Vector3.up * profile[i].height, normal, new Vector2(picture.xMax - picture.width * side / sides, picture.yMin + picture.height * along / longest));
                }
            }

            for (int side = 0; side < sides; side++)
            {
                for (int i = 0; i < last; i++)
                {
                    int right = first + side * (last + 1) + i, left = right + last + 1;
                    if (profile[i + 1].radius > 0f) Painted.AddTriangle(left, left + 1, right + 1);
                    if (profile[i].radius > 0f) Painted.AddTriangle(left, right + 1, right);
                }
            }

            float Length(int i) => new Vector2(profile[i].radius - profile[i - 1].radius, profile[i].height - profile[i - 1].height).magnitude;
        }

        /// <summary>A marigold: eight triangles.</summary>
        void Blossom(Vector3 centre, float radius, Rect picture)
        {
            int first = Painted.Vertices.Count;
            Vector3[] tips = { Vector3.up, Vector3.right, Vector3.forward, -Vector3.right, -Vector3.forward, -Vector3.up };
            foreach (Vector3 tip in tips) Painted.AddVertex(centre + tip * radius, tip, picture.center + new Vector2(tip.x * picture.width, tip.y * picture.height) * 0.4f);
            for (int i = 0; i < 4; i++)
            {
                int a = first + 1 + i, b = first + 1 + (i + 1) % 4;
                Painted.AddTriangle(first, b, a);
                Painted.AddTriangle(first + 5, a, b);
            }
        }

        void AddBlock(float x, float z, float width, float length, float bottom, float top)
        {
            float right = width * 0.5f, forward = length * 0.5f;
            Blocks.Add((new List<Vector2> { new Vector2(x - right, z - forward), new Vector2(x - right, z + forward), new Vector2(x + right, z + forward), new Vector2(x + right, z - forward) }, bottom, top));
        }
    }
}
