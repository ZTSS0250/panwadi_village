// Runs the game's own MapPrefabBuilder outside Unity and saves everything the phone preview needs.
// Usage: export.exe <PanwadiHomecoming folder> <output folder>
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using Panwadi;
using Panwadi.EditorTools;
using UnityEngine;

static class Export
{
    static int Main(string[] args)
    {
        string output = Path.GetFullPath(args[1]);
        Directory.SetCurrentDirectory(args[0]);
        MapPrefabBuilder.Build();

        MapSource map = MapSource.Load("Assets/Maps/panwadi_map.json");
        var land = new LandUse(map);
        WriteMeshes(Path.Combine(output, "meshes.bin"));
        WriteGround(Path.Combine(output, "ground.bin"));
        File.WriteAllText(Path.Combine(output, "solids.json"), Solids(map, land));
        File.WriteAllText(Path.Combine(output, "trees.json"), Trees(map));
        File.WriteAllText(Path.Combine(output, "place.json"), Place(EditorAssets.Definition, map));
        File.WriteAllText(Path.Combine(output, "plan.json"), Plan(map));
        File.WriteAllText(Path.Combine(output, "lamps.json"), Lamps());
        File.WriteAllText(Path.Combine(output, "perches.json"), "[" + string.Join(",", MapPrefabBuilder.Perches.SelectMany(spot => new[] { spot.x, spot.y, spot.z }).Select(value => Number(value, 2))) + "]");
        return 0;
    }

    static Vector3 ToWorld(Transform transform, Vector3 point, bool isDirection)
    {
        for (; transform != null; transform = transform.parent)
        {
            double angle = transform.localRotation.yaw * Math.PI / 180, sin = Math.Sin(angle), cos = Math.Cos(angle);
            point = new Vector3((float)(point.x * cos + point.z * sin), point.y, (float)(point.z * cos - point.x * sin));
            if (!isDirection) point += transform.localPosition;
        }

        return point;
    }

    // three.js is right-handed: Z points south, and triangles are listed the other way round.
    static void WriteMeshes(string path)
    {
        // The page uses the distant houses for the shadows too.
        var items = GameObject.All.Where(item => item.GetComponent<MeshFilter>() != null && !item.name.EndsWith("_Shadow")).ToList();
        using (var file = new BinaryWriter(File.Create(path)))
        {
            file.Write(items.Count);
            foreach (GameObject item in items)
            {
                Mesh mesh = item.GetComponent<MeshFilter>().sharedMesh;
                file.Write(item.name);
                file.Write(item.GetComponent<MeshRenderer>().sharedMaterial.name);
                file.Write(item.GetComponent<MeshCollider>() != null);
                file.Write(item.GetComponent<MeshRenderer>().shadowCastingMode == UnityEngine.Rendering.ShadowCastingMode.On);
                file.Write(mesh.v.Count);
                foreach (Vector3 vertex in mesh.v) WriteVector(file, ToWorld(item.transform, vertex, false));
                foreach (Vector3 normal in mesh.n) WriteVector(file, ToWorld(item.transform, normal, true));
                foreach (Vector2 uv in mesh.uv)
                {
                    file.Write(uv.x);
                    file.Write(uv.y);
                }

                file.Write(mesh.t.Count);
                for (int i = 0; i < mesh.t.Count; i += 3)
                {
                    file.Write(mesh.t[i]);
                    file.Write(mesh.t[i + 2]);
                    file.Write(mesh.t[i + 1]);
                }
            }
        }
    }

    static void WriteVector(BinaryWriter file, Vector3 value)
    {
        file.Write(value.x);
        file.Write(value.y);
        file.Write(-value.z);
    }

    /// <summary>Heights in millimetres (1025 x 1025), then crop, soil and dirt weights (1024 x 1024 x 3). Scrub is the rest.</summary>
    static void WriteGround(string path)
    {
        TerrainData terrain = TerrainData.Last;
        float lowest = GameObject.All.First(item => item.name == "Ground").transform.localPosition.y;
        using (var file = new BinaryWriter(File.Create(path)))
        {
            foreach (float height in terrain.heights) file.Write((short)Math.Round((height * terrain.size.y + lowest) * 1000));
            for (int row = 0; row < 1024; row++)
            {
                for (int column = 0; column < 1024; column++)
                {
                    for (int layer = 0; layer < 3; layer++) file.Write((byte)Math.Round(terrain.cover[row, column, layer] * 255));
                }
            }
        }
    }

    /// <summary>Upright shapes that stop the player and the camera: outline (east, north), bottom and top.</summary>
    static string Solids(MapSource map, LandUse land)
    {
        var shapes = new List<string>();
        var others = new List<string>();
        foreach (MapSource.Building building in map.buildings)
        {
            var house = new House(building, land);
            List<string> blocks = BuildingMesh.Blocks(house).ConvertAll(block => Shape(block.outline, house.Floor + block.bottom, house.Floor + block.top));
            shapes.Add(blocks[0]);
            others.AddRange(blocks.Skip(1));
            others.AddRange(BuildingMesh.Overhangs(house).ConvertAll(block => Shape(block.outline, house.Floor + block.bottom, house.Floor + block.top)));
        }

        // The page counts on the houses being first.
        shapes.AddRange(others);
        shapes.AddRange(map.treePlatforms.Select(platform => Shape(MapPrefabBuilder.TreePlatformRim(platform), land.GroundHeight(platform.x, platform.z) - 1f, MapPrefabBuilder.TreePlatformTop(platform, land))));
        foreach (MapPrefabBuilder.PlacedTemple temple in MapPrefabBuilder.Temples)
        {
            foreach ((List<Vector2> outline, float bottom, float top) in temple.Mesh.Blocks)
            {
                List<Vector2> corners = outline.ConvertAll((Vector2 corner) => { Vector3 spot = temple.ToMap(new Vector3(corner.x, 0f, corner.y)); return new Vector2(spot.x, spot.z); });
                shapes.Add(Shape(corners, temple.Place.y + bottom, temple.Place.y + top));
            }
        }

        // Every box of the shelter, the poles, the bridges and the underpass is stored as 24 vertices in a row.
        string[] boxes = { "Shelter", "Poles_", "Road_bridge_", "Road_underpass_" };
        foreach (GameObject item in GameObject.All.Where(item => boxes.Any(item.name.StartsWith)))
        {
            List<Vector3> corners = item.GetComponent<MeshFilter>().sharedMesh.v.ConvertAll(corner => ToWorld(item.transform, corner, false));
            for (int i = 0; i < corners.Count; i += 24) shapes.Add(Box(corners.GetRange(i, 24)));
        }

        // As the terrain does it: the capsule of the tree, stretched to the size of this one.
        TerrainData terrain = TerrainData.Last;
        var trunks = terrain.trees.Select(tree =>
        {
            CapsuleCollider trunk = terrain.treePrototypes[tree.prototypeIndex].prefab.GetComponent<CapsuleCollider>();
            float x = map.minX + tree.position.x * terrain.size.x, north = map.minZ + tree.position.z * terrain.size.z;
            return $"[{Number(x)},{Number(north)},{Number(trunk.radius * tree.widthScale)},{Number(land.GroundHeight(x, north) + trunk.height * tree.heightScale)}]";
        });
        return "{\"houses\":" + map.buildings.Length + ",\"shapes\":[" + string.Join(",", shapes) + "],\"trunks\":[" + string.Join(",", trunks) + "]}";
    }

    /// <summary>The box may slope along its length, so the block ends at the lowest corner of its top.</summary>
    static string Box(List<Vector3> corners)
    {
        var middle = new Vector2(corners.Average(corner => corner.x), corners.Average(corner => corner.z));
        var edges = corners.GroupBy(corner => (Math.Round(corner.x, 2), Math.Round(corner.z, 2))).Select(edge => edge.ToList())
            .OrderBy(edge => -Math.Atan2(edge[0].z - middle.y, edge[0].x - middle.x)).ToList();
        if (edges.Count != 4) throw new InvalidOperationException("Not a box.");
        return Shape(edges.Select(edge => new Vector2(edge[0].x, edge[0].z)), edges.Min(edge => edge.Min(corner => corner.y)), edges.Min(edge => edge.Max(corner => corner.y)));
    }

    /// <summary>For each kind of tree a list of metres east, metres north, crown radius, height and turn in radians.</summary>
    static string Trees(MapSource map)
    {
        TerrainData terrain = TerrainData.Last;
        return "{" + string.Join(",", terrain.treePrototypes.Select((kind, i) => Text(kind.prefab.name) + ":[" + string.Join(",", terrain.trees.Where(tree => tree.prototypeIndex == i).SelectMany(tree =>
            new[] { map.minX + tree.position.x * terrain.size.x, map.minZ + tree.position.z * terrain.size.z, tree.widthScale, tree.heightScale, tree.rotation }).Select(value => Number(value, 2))) + "]")) + "}";
    }

    /// <summary>Metres east, height, metres north and reach of each lamp.</summary>
    static string Lamps() => "[" + string.Join(",", NightLightBuilder.Lamps.SelectMany(lamp => new[] { lamp.Position.x, lamp.Position.y, lamp.Position.z, lamp.Reach }).Select(value => Number(value, 2))) + "]";

    static string Shape(IEnumerable<Vector2> outline, float bottom, float top) =>
        "{\"b\":" + Number(bottom) + ",\"t\":" + Number(top) + ",\"p\":" + Points(outline) + "}";

    static string Points(IEnumerable<Vector2> points) => "[" + string.Join(",", points.Select(p => Number(p.x) + "," + Number(p.y))) + "]";

    /// <summary>Lines for the map in the pause menu.</summary>
    static string Plan(MapSource map)
    {
        IEnumerable<string> lines = map.waterways.Select(river => Line(river.HasWater ? "river" : "stream", "", river.width, river.points))
            .Concat(map.ponds.Select(pond => Line("pond", "", 0f, pond.points)))
            .Concat(map.fields.Select(field => Line("field", field.use, 0f, field.points)))
            .Concat(map.railways.Select(rail => Line("railway", "Railway", 2.5f, rail.points)))
            .Concat(map.roads.Select(road => Line(road.IsLane ? "lane" : road.IsHighway ? "highway" : "road", road.IsHighway ? "NH 52 (AB Road)" : road.name, road.width, road.points)));
        return "[" + string.Join(",", lines) + "]";
    }

    static string Line(string kind, string name, float width, float[] points) =>
        "{\"kind\":" + Text(kind) + ",\"name\":" + Text(name) + ",\"width\":" + Number(width) + ",\"points\":" + Points(MapSource.ToPoints(points)) + "}";

    static string Place(MapDefinition place, MapSource map)
    {
        var temples = map.temples.Select(temple =>
            "{\"kind\":" + Text(temple.kind) + ",\"x\":" + Number(temple.x) + ",\"north\":" + Number(temple.z) + ",\"heading\":" + Number(temple.heading) + ",\"verified\":" + (temple.verified ? "true" : "false") + "}");
        var landmarks = place.landmarks.Select(mark =>
            "{\"id\":" + Text(mark.id) + ",\"label\":" + Text(mark.label) + ",\"x\":" + Number(mark.position.x) + ",\"north\":" + Number(mark.position.y) +
            ",\"heading\":" + Number(mark.headingDegrees) + ",\"accuracy\":" + Number(mark.accuracy) + ",\"verified\":" + (mark.verified ? "true" : "false") + "}");
        return "{\"originLatitude\":" + place.originLatitude.ToString("R", CultureInfo.InvariantCulture) + ",\"originLongitude\":" + place.originLongitude.ToString("R", CultureInfo.InvariantCulture) +
            ",\"west\":" + Number(place.bounds.xMin) + ",\"east\":" + Number(place.bounds.xMax) + ",\"south\":" + Number(place.bounds.yMin) + ",\"north\":" + Number(place.bounds.yMax) +
            ",\"attribution\":" + Text(place.attribution) + ",\"landmarks\":[" + string.Join(",", landmarks) + "],\"temples\":[" + string.Join(",", temples) + "]}";
    }

    static string Number(float value, int decimals = 3) => Math.Round(value, decimals).ToString(CultureInfo.InvariantCulture);

    static string Text(string value)
    {
        var text = new StringBuilder("\"");
        foreach (char c in value) text.Append(c == '"' || c == '\\' ? "\\" + c : c < ' ' || c > '~' ? "\\u" + ((int)c).ToString("x4") : c.ToString());
        return text.Append('"').ToString();
    }
}
