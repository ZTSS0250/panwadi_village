using System; using System.Collections.Generic; using System.Diagnostics; using System.IO; using System.Linq; using UnityEngine; using Panwadi; using Panwadi.EditorTools;
static class Program {
  static int failed;
  /// <summary>Normals of round shapes are smoothed, so at a sharp neck they lean a little more than 90 degrees away from the triangle. A triangle that is turned round gives about -1.</summary>
  const double RoundedOff = -0.05;
  /// <summary>The places in the map file, as latitude and longitude and in metres.</summary>
  sealed class Places { public sealed class Mark { public double lat = 0, lon = 0; public float x = 0, z = 0; } public Mark[] landmarks = null; }
  static void Check(bool ok, string what) { Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what); if (!ok) failed++; }
  static Vector3 World(Transform t, Vector3 p, bool direction = false) { for (; t != null; t = t.parent) { double a = t.localRotation.yaw * Math.PI / 180, s = Math.Sin(a), c = Math.Cos(a); p = new Vector3((float)(p.x * c + p.z * s), p.y, (float)(p.z * c - p.x * s)); if (!direction) p += t.localPosition; } return p; }
  static float Gap(List<Vector2> l, Vector2 p, bool closed) { float best = float.MaxValue; int n = closed ? l.Count : l.Count - 1; for (int i = 0; i < n; i++) { Vector2 a = l[i], d = l[(i + 1) % l.Count] - a; float t = Mathf.Clamp01(Vector2.Dot(p - a, d) / Math.Max(d.sqrMagnitude, 1e-9f)); best = Math.Min(best, (p - a - d * t).magnitude); } return best; }
  static int Main(string[] args) {
    Directory.SetCurrentDirectory(args[0]); var watch = Stopwatch.StartNew();
    MapPrefabBuilder.Build(); Console.WriteLine("map built in " + watch.Elapsed.TotalSeconds.ToString("F1") + " s");
    var map = MapSource.Load("Assets/Maps/panwadi_map.json"); var land = new LandUse(map); var def = EditorAssets.Definition;
    var items = GameObject.All.Where(g => g.GetComponent<MeshFilter>() != null && !g.name.EndsWith("_Shadow")).ToList();

    long tris = 0, nearTris = 0; int wrong = 0, flat = 0, bad = 0; double widest = 1;
    foreach (var g in items) { var m = g.GetComponent<MeshFilter>().sharedMesh; tris += m.t.Count / 3; if (!g.name.EndsWith("_Far")) nearTris += m.t.Count / 3; int w = 0, f = 0;
      if (m.v.Any(p => float.IsNaN(p.x + p.y + p.z) || float.IsInfinity(p.x + p.y + p.z)) || m.v.Count != m.n.Count || m.v.Count != m.uv.Count || m.t.Any(i => i < 0 || i >= m.v.Count)) bad++;
      bool leaves = g.name.StartsWith("Tree_") || g.name.StartsWith("Temple_leaves_"); for (int i = 0; i < m.t.Count; i += 3) { var c = Vector3.Cross(m.v[m.t[i + 1]] - m.v[m.t[i]], m.v[m.t[i + 2]] - m.v[m.t[i]]); if (c.magnitude < 1e-6f) { f++; continue; } if (leaves) continue; Vector3 n = m.n[m.t[i]] + m.n[m.t[i + 1]] + m.n[m.t[i + 2]]; double same = Vector3.Dot(c, n) / (c.magnitude * Math.Max(n.magnitude, 1e-6f)); widest = Math.Min(widest, same); if (same > RoundedOff) continue; if (w++ < 5) Console.WriteLine("      reversed in " + g.name + " near " + m.v[m.t[i]].x.ToString("F1") + "," + m.v[m.t[i]].z.ToString("F1") + " height " + m.v[m.t[i]].y.ToString("F2") + ", " + (c.magnitude / 2).ToString("F4") + " m2"); }
      if (w + f > 0) Console.WriteLine("      " + g.name + ": " + w + " reversed, " + f + " degenerate of " + m.t.Count / 3); wrong += w; flat += f; }
    Check(bad == 0, "all " + items.Count + " meshes have finite, consistent vertex data"); Check(wrong == 0, "every triangle faces the way its normal says (" + wrong + " reversed, the widest angle of a rounded edge " + (Math.Acos(widest) * 180 / Math.PI).ToString("F0") + " degrees)"); Check(flat == 0, "no degenerate triangles (" + flat + ")");
    Console.WriteLine("      triangles: " + nearTris + " at full detail, largest mesh " + items.Max(g => g.GetComponent<MeshFilter>().sharedMesh.t.Count / 3) + ", trees " + TerrainData.Last.trees.Length + " (" + string.Join(", ", TerrainData.Last.treePrototypes.Select((t, k) => t.prefab.name + " " + TerrainData.Last.trees.Count(o => o.prototypeIndex == k) + " x " + items.Where(i => i.name.StartsWith(t.prefab.name + "_")).Select(i => i.GetComponent<MeshFilter>().sharedMesh.t.Count / 3).Aggregate("", (a, b) => a + "/" + b))) + "), house chunks " + GameObject.All.Count(g => g.GetComponent<LODGroup>() != null));

    var houses = map.buildings.Select(b => new House(b, land)).ToArray(); Console.WriteLine("      " + houses.Count(h => h.FloorHeight > 3.2f) + " houses are taller because of the slope, up to " + houses.Max(h => h.FloorHeight).ToString("F2") + " m a floor");
    int inward = 0, holes = 0, spots = 0, mixed = 0, deep = 0, lowRoofs = 0, sheets = 0; string holeAt = "", mixedAt = "", buriedAt = "", hangingAt = "", leastAt = "", inwardAt = ""; float buried = 0, hanging = 0, leastRoof = 99;
    for (int h = 0; h < houses.Length; h++) { var house = houses[h]; var o = house.Outline; Func<Vector2, float> ground = house.Ground;
      foreach (bool simple in new[] { true, false }) { var m = new MeshBuffer(); if (simple) BuildingMesh.AppendSimple(m, house); else BuildingMesh.AppendDetailed(m, house);
        var up3 = new List<(Vector3 a, Vector3 b, Vector3 c)>();
        for (int i = 0; i < m.Triangles.Count; i += 3) { Vector3 p = m.Vertices[m.Triangles[i]], q = m.Vertices[m.Triangles[i + 1]], r = m.Vertices[m.Triangles[i + 2]], n = m.Normals[m.Triangles[i]]; sheets++;
          var uv = new[] { m.Uvs[m.Triangles[i]], m.Uvs[m.Triangles[i + 1]], m.Uvs[m.Triangles[i + 2]] }; const float e = 0.0005f; if (uv.Any(u => u.x < 0 || u.x > 1 || u.y < 0 || u.y > 1) || Math.Floor(uv.Min(u => u.x) * 8 + e) != Math.Floor(uv.Max(u => u.x) * 8 - e) || Math.Floor(uv.Min(u => u.y) * 8 + e) != Math.Floor(uv.Max(u => u.y) * 8 - e)) { mixed++; mixedAt = o[0].x + "," + o[0].y + " " + string.Join(" ", uv.Select(u => (u.x * 8).ToString("F3") + "/" + (u.y * 8).ToString("F3"))); }
          if (n.y > 0.5f && Math.Max(p.y, Math.Max(q.y, r.y)) >= house.WallHeight - 0.02f) up3.Add((p, q, r));
          { float lowY = Math.Min(p.y, Math.Min(q.y, r.y)), highY = Math.Max(p.y, Math.Max(q.y, r.y)); if (highY - lowY < 1.2f && highY > 0.01f && lowY < house.WallHeight - 0.01f) continue; } if (Math.Abs(n.y) > 0.3f || Gap(o, new Vector2(p.x, p.z), true) > 0.01f || Gap(o, new Vector2(r.x, r.z), true) > 0.01f) continue; var mid = new Vector2((p.x + r.x) / 2, (p.z + r.z) / 2); if (Gap(o, mid, true) > 0.01f) continue; var d = new Vector2(n.x, n.z) * 0.03f; if (Polygon.Contains(o, mid + d) || !Polygon.Contains(o, mid - d)) { inward++; inwardAt = mid.x + "," + mid.y; } }
        for (float x = (float)Math.Floor(o.Min(p => p.x)); x < o.Max(p => p.x); x += 0.7f) for (float z = (float)Math.Floor(o.Min(p => p.y)); z < o.Max(p => p.y); z += 0.7f) { var s = new Vector2(x, z); if (!Polygon.Contains(o, s) || Gap(o, s, true) < 0.02f) continue; spots++; bool covered = false; foreach (var tri in up3) { double d1 = (tri.b.x - tri.a.x) * (z - tri.a.z) - (tri.b.z - tri.a.z) * (x - tri.a.x), d2 = (tri.c.x - tri.b.x) * (z - tri.b.z) - (tri.c.z - tri.b.z) * (x - tri.b.x), d3 = (tri.a.x - tri.c.x) * (z - tri.c.z) - (tri.a.z - tri.c.z) * (x - tri.c.x); if (d1 <= 1e-4 && d2 <= 1e-4 && d3 <= 1e-4 || d1 >= -1e-4 && d2 >= -1e-4 && d3 >= -1e-4) { covered = true; break; } } if (!covered) { holes++; holeAt = x + "," + z + (simple ? " simple" : " detailed"); } } }
      float up = o.Max(p => ground(p)), down = -o.Min(p => ground(p)); if (up > 0.8f) deep++; if (up > buried) { buried = up; buriedAt = o[0].x + "," + o[0].y; } if (down > hanging) { hanging = down; hangingAt = o[0].x + "," + o[0].y; }
      for (int i = 0; i < o.Count; i++) { Vector2 a = o[i], d = o[(i + 1) % o.Count] - a; int k = Math.Max(1, (int)d.magnitude); for (int s = 0; s <= k; s++) { var p = a + d * ((float)s / k); float left = house.RoofHeight(p) - ground(p); if (left < leastRoof) { leastRoof = left; leastAt = p.x + "," + p.y; } if (left < 2f) lowRoofs++; } } }
    Check(inward == 0, "all house walls face outwards (" + inward + " wrong " + inwardAt + ")"); Check(holes == 0, "roofs cover the whole footprint, near and far (" + holes + " holes at " + spots + " spots " + holeAt + ")"); Check(mixed == 0, "each triangle of a house shows one cell of the atlas (" + mixed + " of " + sheets + " do not " + mixedAt + ")"); Check(hanging < 3.1f, "every house reaches into the ground (deepest corner " + hanging.ToString("F2") + " m below the floor at " + hangingAt + ", walls reach 3.2 m)"); Check(leastRoof > 0.2f, "no roof lies below the ground beside it (lowest " + leastRoof.ToString("F2") + " m above it at " + leastAt + ", " + lowRoofs + " places below 2 m)"); Check(buried < 4f && deep < 60, "no house is buried (highest ground " + buried.ToString("F2") + " m above the floor at " + buriedAt + ", " + deep + " houses above 0.8 m)");
    { float reachFar = 0; int reachOver = 0, coveredTwice = 0, lids = 0; string farAt = "", twiceAt = "";
      foreach (var house in houses.Where(h => h.Roof != House.RoofKind.Flat)) { var m = new MeshBuffer(); RoofMesh.AppendSimple(m, house); var o = house.Outline; if (house.RoofPlan == null) lids++; float own = 0; string ownAt = "";
        var up3 = Enumerable.Range(0, m.Triangles.Count / 3).Where(i => m.Normals[m.Triangles[i * 3]].y > 0.5f).Select(i => (a: m.Vertices[m.Triangles[i * 3]], b: m.Vertices[m.Triangles[i * 3 + 1]], c: m.Vertices[m.Triangles[i * 3 + 2]])).ToList();
        for (float x = o.Min(p => p.x) - 6.03f; x < o.Max(p => p.x) + 6; x += 0.5f) for (float z = o.Min(p => p.y) - 6.03f; z < o.Max(p => p.y) + 6; z += 0.5f) { int n = 0;
          foreach (var tri in up3) { double d1 = (tri.b.x - tri.a.x) * (z - tri.a.z) - (tri.b.z - tri.a.z) * (x - tri.a.x), d2 = (tri.c.x - tri.b.x) * (z - tri.b.z) - (tri.c.z - tri.b.z) * (x - tri.b.x), d3 = (tri.a.x - tri.c.x) * (z - tri.c.z) - (tri.a.z - tri.c.z) * (x - tri.c.x); if (d1 < -1e-3 && d2 < -1e-3 && d3 < -1e-3 || d1 > 1e-3 && d2 > 1e-3 && d3 > 1e-3) n++; }
          var s = new Vector2(x, z); if (n > 1) { coveredTwice++; twiceAt = x + "," + z; } if (n == 0 || Polygon.Contains(o, s)) continue; float gap = Gap(o, s, true); if (gap > own) { own = gap; ownAt = x + "," + z; } }
        if (own > 1f) reachOver++; if (own > reachFar) { reachFar = own; farAt = ownAt; } }
      Check(reachFar < 1.6f, "no sloping roof reaches far beyond the walls (at most " + reachFar.ToString("F2") + " m at " + farAt + ", " + reachOver + " more than 1 m, " + lids + " houses too crooked for eaves)"); Check(coveredTwice == 0, "no two pieces of a roof lie in the same place (" + coveredTwice + " spots " + twiceAt + ")"); }
    { int cables = 0, through = 0, ends = 0; string throughAt = "";
      var near = houses.Select(house => { var m = new MeshBuffer(); BuildingMesh.AppendDetailed(m, house); return (house, m, x0: m.Vertices.Min(v => v.x), x1: m.Vertices.Max(v => v.x), z0: m.Vertices.Min(v => v.z), z1: m.Vertices.Max(v => v.z)); }).ToArray();
      foreach (var g in items.Where(g => g.name.StartsWith("Cables_"))) { var m = g.GetComponent<MeshFilter>().sharedMesh;
        for (int i = 0; i < m.t.Count; i += 18) { Vector3 p = World(g.transform, m.v[m.t[i]]), q = World(g.transform, m.v[m.t[i + 2]]); cables++; var d = q - p; float length = d.magnitude; bool hit = false;
          foreach (var n in near) { if (hit || Math.Max(p.x, q.x) < n.x0 || Math.Min(p.x, q.x) > n.x1 || Math.Max(p.z, q.z) < n.z0 || Math.Min(p.z, q.z) > n.z1) continue;
            for (int k = 0; k < n.m.Triangles.Count && !hit; k += 3) { var lift = Vector3.up * n.house.Floor; Vector3 a = n.m.Vertices[n.m.Triangles[k]] + lift, b = n.m.Vertices[n.m.Triangles[k + 1]] + lift, c = n.m.Vertices[n.m.Triangles[k + 2]] + lift, normal = Vector3.Cross(b - a, c - a); float along = Vector3.Dot(normal, d); if (Math.Abs(along) < 1e-7f) continue; float s = Vector3.Dot(normal, a - p) / along; if (s < 0 || s > 1) continue; var x = p + d * s; if (Vector3.Dot(Vector3.Cross(b - a, x - a), normal) < 0 || Vector3.Dot(Vector3.Cross(c - b, x - b), normal) < 0 || Vector3.Dot(Vector3.Cross(a - c, x - c), normal) < 0) continue; if ((1 - s) * length < 0.25f) { ends++; continue; } hit = true; if (++through <= 12) throughAt += " | " + x.x.ToString("F1") + "," + x.z.ToString("F1") + " height " + (x.y - n.house.Floor).ToString("F2") + " " + n.house.Roof + " wall " + n.house.WallHeight.ToString("F2") + " before the end " + ((1 - s) * length).ToString("F2"); } } } }
      Check(through == 0, "no cable runs through a house (" + through + " do, " + ends + " end at a wall, " + cables + " pieces)" + throughAt); }
    { int Count(Func<House, bool> which) => houses.Count(which); Console.WriteLine("      houses: " + string.Join(", ", Enum.GetValues(typeof(House.RoofKind)).Cast<House.RoofKind>().Select(k => k + " roof " + Count(h => h.Roof == k))) + "; old " + Count(h => h.IsOld) + ", unfinished " + Count(h => h.IsUnfinished) + ", slabs " + Count(h => h.HasSlabs) + ", balconies " + Count(h => h.HasBalcony) + ", stair rooms " + Count(h => h.HasStairRoom) + ", tanks " + Count(h => h.HasTank) + ", platforms " + Count(h => h.PlatformDepth > 0));
      Console.WriteLine("      fronts: " + string.Join(", ", houses.GroupBy(h => h.LookOf(Math.Max(0, h.Front), 0)).OrderBy(g => g.Key).Select(g => g.Key + " " + g.Count()))); }

    { int covered = 0, hangingDoors = 0, inTheWay = 0, buriedWindows = 0, facing = 0, fronts = 0; float worst = 0, air = 0; string worstAt = "", blockedAt = "";
      var posts = MapSource.ToPoints(map.poles).Select(p => new { at = p, radius = 0.16f }).ToList(); for (int i = 0; i < map.trees.Length; i += 4) posts.Add(new { at = new Vector2(map.trees[i], map.trees[i + 1]), radius = TreeMesh.TrunkRadius * map.trees[i + 3] });
      var ways = map.roads.Select(r => new { line = MapSource.ToPoints(r.points), half = r.width / 2 }).ToList();
      foreach (var house in houses) { if (house.Front < 0) continue; fronts++;
        var panels = house.Panels(house.Front, 0); int doorIndex = house.DoorPanel(panels); var panel = panels[doorIndex]; var mid = Vector2.Lerp(house.Start(house.Front), house.End(house.Front), (panel.From + panel.To) * 0.5f / house.Length(house.Front)); var outwards = house.Outwards(house.Front); var along = new Vector2(outwards.y, -outwards.x);
        float earth = Math.Max(house.Ground(mid), Math.Max(house.Ground(mid + along * 0.5f), house.Ground(mid - along * 0.5f))), below = -house.Ground(mid + outwards * 0.2f);
        if (earth > 0.2f) covered++; if (earth > worst) { worst = earth; worstAt = mid.x.ToString("F1") + "," + mid.y.ToString("F1"); } if (below > 0.25f) hangingDoors++; air = Math.Max(air, below);
        foreach (var post in posts) { var d = post.at - mid; float o = Vector2.Dot(d, outwards), s = Math.Abs(Vector2.Dot(d, along)); if (o > -0.2f && o < 1.3f && s < 0.5f + post.radius) { inTheWay++; blockedAt += " " + post.at.x.ToString("F1") + "," + post.at.y.ToString("F1"); } }
        if (ways.Any(w => { float best = float.MaxValue; var to = mid; for (int i = 1; i < w.line.Count; i++) { var d = w.line[i] - w.line[i - 1]; var p = w.line[i - 1] + d * Mathf.Clamp01(Vector2.Dot(mid - w.line[i - 1], d) / Math.Max(1e-6f, d.sqrMagnitude)); if ((p - mid).magnitude < best) { best = (p - mid).magnitude; to = p; } } return best - w.half < 14 && (best < 0.4f || Vector2.Dot(to - mid, outwards) > best * 0.55f); })) facing++;
        for (int wall = 0; wall < house.Outline.Count; wall++) { var all1 = house.Panels(wall, 0); for (int i = 0; i < all1.Count; i++) { var t = house.Texture(wall, 0, i, all1[i], false); var look = house.LookOf(wall, 0); var w0 = BuildingAtlas.Wall(look, WallBay.Window); if (t.x != w0.x || t.y != w0.y) continue; var m0 = Vector2.Lerp(house.Start(wall), house.End(wall), (all1[i].From + all1[i].To) * 0.5f / house.Length(wall)); if (house.Ground(m0) > 0.33f * house.FloorHeight) buriedWindows++; } } }
      Console.WriteLine("      doors: " + fronts + ", " + facing + " of them face a road or lane within 14 m");
      Check(covered <= 6 && worst < 0.45f, "no door stands in the earth (" + covered + " by more than 0.2 m, worst " + worst.ToString("F2") + " m at " + worstAt + ")"); Check(hangingDoors <= 8 && air < 0.6f, "no door hangs in the air (" + hangingDoors + " more than 0.25 m above the ground, worst " + air.ToString("F2") + " m)"); Check(buriedWindows == 0, "no window looks into the earth (" + buriedWindows + ")"); Check(inTheWay <= 1, "no pole or trunk stands before a door (" + inTheWay + blockedAt + ")"); }
    { int above = 0, looked = 0; float most = 0; string aboveAt = ""; var all2 = GameObject.All.Where(g => g.name.StartsWith("Road_") && g.GetComponent<MeshFilter>() != null).ToList();
      foreach (var bridge in map.bridges.Select((b, n) => new { b, n })) { if (bridge.b.isRailway) continue; var l = MapSource.ToPoints(bridge.b.points); float x0 = l.Min(p => p.x) - 6, x1 = l.Max(p => p.x) + 6, z0 = l.Min(p => p.y) - 6, z1 = l.Max(p => p.y) + 6;
        List<Vector3[]> Near(Func<GameObject, bool> which) => all2.Where(which).SelectMany(g => { var m = g.GetComponent<MeshFilter>().sharedMesh; return Enumerable.Range(0, m.t.Count / 3).Select(k => new[] { m.v[m.t[k * 3]], m.v[m.t[k * 3 + 1]], m.v[m.t[k * 3 + 2]] }); }).Where(t => t.Any(p => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1)).ToList();
        float TopOf(List<Vector3[]> list, Vector2 p) { float best = float.MinValue; foreach (var t in list) { double det = (t[1].z - t[2].z) * (t[0].x - t[2].x) + (t[2].x - t[1].x) * (t[0].z - t[2].z); if (Math.Abs(det) < 1e-9) continue; double u = ((t[1].z - t[2].z) * (p.x - t[2].x) + (t[2].x - t[1].x) * (p.y - t[2].z)) / det, v = ((t[2].z - t[0].z) * (p.x - t[2].x) + (t[0].x - t[2].x) * (p.y - t[2].z)) / det; if (u < 0 || v < 0 || u + v > 1) continue; best = Math.Max(best, (float)(u * t[0].y + v * t[1].y + (1 - u - v) * t[2].y)); } return best; }
        var deck = Near(g => g.name == "Road_bridge_" + bridge.n); var road = Near(g => !g.name.StartsWith("Road_bridge_") && !g.name.StartsWith("Road_underpass_") && !g.name.StartsWith("Road_crossing_"));
        for (int i = 1; i < l.Count; i++) { float len = (l[i] - l[i - 1]).magnitude; var dir = (l[i] - l[i - 1]) / len; for (float d = 0; d < len; d += 0.2f) foreach (float side in new[] { -0.45f, -0.2f, 0f, 0.2f, 0.45f }) { var p = l[i - 1] + dir * d + new Vector2(dir.y, -dir.x) * (side * bridge.b.width); float over = TopOf(deck, p) - TopOf(road, p); if (over < -100 || over > 100) continue; looked++; if (over > 0) above++; if (over > most) { most = over; aboveAt = p.x.ToString("F1") + "," + p.y.ToString("F1"); } } } }
      Check(looked > 500 && above == 0, "the decks of the bridges stay below the road (" + above + " of " + looked + " places not, up to " + most.ToString("F3") + " m " + aboveAt + ")"); }

    float poke = 0, hover = 0; string hoverAt = ""; double widthError = 0; string pokeAt = "", widthAt = "";
    foreach (var r in map.roads) { var l = MapSource.ToPoints(r.points); float top = r.IsHighway ? 0.22f : r.IsLane ? 0.045f : 0.08f; var rib = new MeshBuffer(); RibbonMesh.Append(rib, l, new RibbonMesh.Profile { HalfWidth = r.width / 2, Top = top, Bottom = top, OnlyTop = true, TextureLength = 5 });
      for (int i = 0; i < rib.Triangles.Count; i += 6) { var a = rib.Vertices[rib.Triangles[i]]; var b = rib.Vertices[rib.Triangles[i + 1]]; var d = rib.Vertices[rib.Triangles[i + 5]]; var along = new Vector2(b.x - a.x, b.z - a.z).normalized; var across = new Vector2(d.x - a.x, d.z - a.z); double w = Math.Abs(across.x * along.y - across.y * along.x); if (Math.Abs(w - r.width) > widthError) { widthError = Math.Abs(w - r.width); widthAt = r.type + " " + r.width + " m " + a.x + "," + a.z; } }
      for (int i = 1; i < l.Count; i++) { int k = Math.Max(1, (int)(l[i] - l[i - 1]).magnitude / 3); var dir = (l[i] - l[i - 1]).normalized; for (int s = 0; s <= k; s++) foreach (float side in new[] { -0.5f, 0, 0.5f }) { var p = Vector2.Lerp(l[i - 1], l[i], (float)s / k) + new Vector2(dir.y, -dir.x) * (side * r.width); float over = land.GroundHeight(p.x, p.y) - land.SurfaceHeight(Vector2.Lerp(l[i - 1], l[i], (float)s / k).x, Vector2.Lerp(l[i - 1], l[i], (float)s / k).y) - top; if (over > poke && !map.roads.Any(o => o != r && o.width >= r.width - 1 && Gap(MapSource.ToPoints(o.points), p, false) < o.width / 2)) { poke = over; pokeAt = r.type + " " + p.x + "," + p.y; } float under = -over - top - 0.25f; if (under > hover && !map.bridges.Any(b => Gap(MapSource.ToPoints(b.points), p, false) < b.width / 2 + 4)) { hover = under; hoverAt = r.type + " " + p.x + "," + p.y; } } } }
    Check(poke <= 0.05f, "ground never pokes through a road (worst " + poke.ToString("F2") + " m " + pokeAt + ")"); Check(hover <= 0, "roads never hang in the air (worst " + hover.ToString("F2") + " m " + hoverAt + ")"); Check(widthError < 0.25, "roads keep their width in bends (worst error " + widthError.ToString("F2") + " m, " + widthAt + ")");

    var h2 = TerrainData.Last.heights; float lo = h2.Cast<float>().Min(), hi = h2.Cast<float>().Max(); Check(lo > 0 && hi < 1, "terrain heights fit their range (" + lo.ToString("F2") + " to " + hi.ToString("F2") + ")"); Check(TerrainData.Last.size.x == map.Bounds.width, "terrain covers the map (" + TerrainData.Last.size.x + " m)");
    var cv = TerrainData.Last.cover; double sumErr = 0, neg = 0; var share = new double[4]; for (int r = 0; r < 1024; r++) for (int c = 0; c < 1024; c++) { double s = 0; for (int k = 0; k < 4; k++) { s += cv[r, c, k]; neg = Math.Min(neg, cv[r, c, k]); share[k] += cv[r, c, k] / 1048576.0; } sumErr = Math.Max(sumErr, Math.Abs(s - 1)); }
    Check(sumErr < 1e-4 && neg > -1e-5, "ground paint adds up to 100% everywhere (crop " + share[0].ToString("P0") + ", soil " + share[1].ToString("P0") + ", dirt " + share[2].ToString("P0") + ", scrub " + share[3].ToString("P0") + ")");
    foreach (var w in map.waterways.Where(w => w.HasWater)) { var l = MapSource.ToPoints(w.points); var levels = LandUse.WaterLevels(w); float shallow = float.MaxValue, dry = 0; string shallowAt = "", spillAt = ""; int spill = 0, all0 = 0; for (int i = 1; i < l.Count; i++) { var dir = (l[i] - l[i - 1]).normalized; if (!map.Bounds.xMin.Equals(float.NaN) && (Math.Abs(l[i].x - map.Bounds.center.x) > 1015 || Math.Abs(l[i].y - map.Bounds.center.y) > 1015)) continue; for (int k = 0; k < 4; k++) { var p = Vector2.Lerp(l[i - 1], l[i], k / 4f); float level = Mathf.Lerp(levels[i - 1], levels[i], k / 4f), under = level - land.GroundHeight(p.x, p.y); if (under < shallow) { shallow = under; shallowAt = p.x + "," + p.y; } foreach (int side in new[] { -1, 1 }) { all0++; var q = p + new Vector2(dir.y, -dir.x) * (side * (w.width / 2 + 3.2f)); if (land.GroundHeight(q.x, q.y) < level) { spill++; dry = Math.Max(dry, level - land.GroundHeight(q.x, q.y)); spillAt = q.x + "," + q.y; } } } }
      Check(shallow > 0.1f, "river bed is below the water line everywhere (shallowest " + shallow.ToString("F2") + " m at " + shallowAt + ")"); Check(spill < all0 * 0.02, "the banks hide the edge of the river (" + spill + " of " + all0 + " places not, up to " + dry.ToString("F2") + " m, last at " + spillAt + ")"); }
    foreach (var pond in map.ponds) { var edge = MapSource.ToPoints(pond.points); var outer = Polygon.Grow(edge, 1.6f); var inner = Polygon.Grow(edge, -6f); float lowest = outer.Min(p => land.GroundHeight(p.x, p.y)) - pond.level, highest = inner.Where(p => Polygon.Contains(edge, p)).Max(p => land.GroundHeight(p.x, p.y)) - pond.level; Check(lowest > 0 && highest < -0.1f, "the pond has a shore all around (lowest shore " + lowest.ToString("F2") + " m above the water, bottom at least " + (-highest).ToString("F2") + " m below it)"); }
    { int bad0 = 0; float tall = 0, wide = 0; string badAt = ""; for (int i = 0; i < map.trees.Length; i += 4) { var p = new Vector2(map.trees[i], map.trees[i + 1]); tall = Math.Max(tall, map.trees[i + 2]); wide = Math.Max(wide, map.trees[i + 3]); float r = TreeMesh.TrunkRadius * map.trees[i + 3]; bool hit = map.buildings.Any(b => { var o = MapSource.ToPoints(b.points); return (o[0] - p).sqrMagnitude < 14400 && (Polygon.Contains(o, p) || Gap(o, p, true) < r); }) || map.roads.Any(o => Gap(MapSource.ToPoints(o.points), p, false) < o.width / 2 + r) || map.railways.Any(o => Gap(MapSource.ToPoints(o.points), p, false) < 2 + r); if (hit) { bad0++; badAt = p.x + "," + p.y; } } Check(bad0 == 0, "no trunk stands in a house, road or railway (" + bad0 + " " + badAt + "; tallest tree " + tall + " m, widest crown " + (2 * wide) + " m)"); }
    foreach (var bridge in map.bridges) { var l = MapSource.ToPoints(bridge.points); float free = float.MaxValue; foreach (var w in map.waterways.Where(w => w.HasWater)) { var river = MapSource.ToPoints(w.points); var levels = LandUse.WaterLevels(w); for (int i = 0; i < river.Count; i++) if (Gap(l, river[i], false) < bridge.width / 2 + 3) { float deck = l.Where(p => (p - river[i]).magnitude < 12).DefaultIfEmpty(l[l.Count / 2]).Min(p => land.SurfaceHeight(p.x, p.y)); free = Math.Min(free, deck + (bridge.isRailway ? 0.1f : bridge.isHighway ? 0.22f : 0.08f) - (bridge.IsHigh ? 0.8f : 0.35f) - levels[i]); } } Console.WriteLine("      bridge at " + l[l.Count / 2].x.ToString("F0") + "," + l[l.Count / 2].y.ToString("F0") + (bridge.isRailway ? " railway" : bridge.isHighway ? " highway" : " road") + " " + (l[l.Count - 1] - l[0]).magnitude.ToString("F0") + " m long, " + free.ToString("F2") + " m of air above the water"); Check(free > (bridge.IsHigh ? 2f : 0.2f), "the bridge clears the water"); }
    foreach (var pass in map.underpasses) { var l = MapSource.ToPoints(pass.points); var m = pass.Middle; float roof = land.TrackHeight(m.x, m.y) - LandUse.UnderpassRoof, room = float.MaxValue, ramp0 = 0; var rail = MapSource.ToPoints(map.railways[0].points); Vector2 last0 = l[0]; float lastH = land.SurfaceHeight(l[0].x, l[0].y);
      for (int i = 1; i < l.Count; i++) { int k = (int)Math.Ceiling((l[i] - l[i - 1]).magnitude); var dir = (l[i] - l[i - 1]).normalized; for (int s = 0; s <= k; s++) { var p = Vector2.Lerp(l[i - 1], l[i], (float)s / k); float h = land.SurfaceHeight(p.x, p.y); if ((p - last0).magnitude > 1.5f) { ramp0 = Math.Max(ramp0, Math.Abs(h - lastH) / (p - last0).magnitude); last0 = p; lastH = h; } if (Gap(rail, p, false) < 3.6f) foreach (float side in new[] { -1f, 0, 1f }) { var q = p + new Vector2(dir.y, -dir.x) * (side * (pass.width / 2 + 0.4f)); room = Math.Min(room, roof - Math.Max(land.GroundHeight(q.x, q.y), h + LandUse.VillageRoadTop)); } } }
      Check(room > 2.85f, "headroom in the underpass: " + room.ToString("F2") + " m, ramps up to " + ramp0.ToString("P1"));
      float hang = 0, gone = 0, mast = float.MaxValue; for (int i = 1; i < rail.Count; i++) { float len = (rail[i] - rail[i - 1]).magnitude; for (float d = 0; d < len; d += 0.5f) { var p = Vector2.Lerp(rail[i - 1], rail[i], d / len); float away = (p - m).magnitude; if (away < 30 && away > pass.width / 2 + 0.5f + 8f - 0.3f) hang = Math.Max(hang, land.TrackHeight(p.x, p.y) - land.GroundHeight(p.x, p.y)); if (Math.Abs((gone + d) % 55 - 27.5f) < 0.3f) mast = Math.Min(mast, away); } gone += len; }
      Check(hang < 0.24f, "the railway bank carries the track up to the underpass (gap below the ballast at most " + hang.ToString("F2") + " m)"); Check(mast > 6, "no mast stands in the underpass (nearest " + mast.ToString("F0") + " m away)");
      float near = map.buildings.Min((MapSource.Building b) => MapSource.ToPoints(b.points).Min((Vector2 p) => Gap(l, p, false))); Console.WriteLine("      nearest house to the underpass road: " + near.ToString("F1") + " m from its middle"); }
    { var pitch = new Dictionary<string, double>(); var steepAt = new Dictionary<string, string>(); steepAt["railway"] = ""; foreach (var r in map.roads) { var l = MapSource.ToPoints(r.points); string kind = r.IsHighway ? "highway" : r.IsLane ? "lane" : "road"; for (int i = 1; i < l.Count; i++) { float len = (l[i] - l[i - 1]).magnitude; for (float d = 0; d + 4 <= len; d += 4) { var a = Vector2.Lerp(l[i - 1], l[i], d / len); var b = Vector2.Lerp(l[i - 1], l[i], (d + 4) / len); double g0 = Math.Abs(land.SurfaceHeight(b.x, b.y) - land.SurfaceHeight(a.x, a.y)) / 4; if (!pitch.ContainsKey(kind) || pitch[kind] < g0) { pitch[kind] = g0; steepAt[kind] = a.x.ToString("F0") + "," + a.y.ToString("F0"); } } } } foreach (var r in map.railways) { var l = MapSource.ToPoints(r.points); for (int i = 1; i < l.Count; i++) { float len = (l[i] - l[i - 1]).magnitude; for (float d = 0; d + 4 <= len; d += 4) { var a = Vector2.Lerp(l[i - 1], l[i], d / len); var b = Vector2.Lerp(l[i - 1], l[i], (d + 4) / len); double g0 = Math.Abs(land.TrackHeight(b.x, b.y) - land.TrackHeight(a.x, a.y)) / 4; if (!pitch.ContainsKey("railway") || pitch["railway"] < g0) pitch["railway"] = g0; } } } Console.WriteLine("      steepest: " + string.Join(", ", pitch.Select(p => p.Key + " " + p.Value.ToString("P1") + " at " + steepAt[p.Key]))); Check(pitch["highway"] < 0.05 && pitch["railway"] < 0.025 && pitch["road"] < 0.18 && pitch["lane"] < 0.3, "roads and rails are not too steep"); }

    MapLandmark stop; Check(def.TryGetLandmark("bus_stop", out stop), "bus stop landmark is present"); var at = new Vector3(stop.position.x, 0, stop.position.y);
    var marks = JsonUtility.FromJson<Places>(File.ReadAllText("Assets/Maps/panwadi_map.json")).landmarks; float off = marks.Max(m => { var w = def.ToWorld(m.lat, m.lon); return Math.Max(Math.Abs(w.x - m.x), Math.Abs(w.z - m.z)); }); Check(off < 0.05, "Unity and the map tool agree on coordinates (" + marks.Length + " places, at most " + off.ToString("F2") + " m apart)");
    double la, lo2; def.ToGeographic(new Vector3(500, 0, -700), out la, out lo2); var back = def.ToWorld(la, lo2); Check(Math.Abs(back.x - 500) < 0.05 && Math.Abs(back.z + 700) < 0.05, "coordinate conversion works both ways"); Console.WriteLine("      " + def.Describe(at));
    double ang = stop.headingDegrees * Math.PI / 180; var arrive = new Vector2(stop.position.x + 3.5f * (float)Math.Sin(ang), stop.position.y + 3.5f * (float)Math.Cos(ang)); float nearestHouse = map.buildings.Min((MapSource.Building b) => MapSource.ToPoints(b.points).Min((Vector2 p) => (p - arrive).magnitude)); Check(nearestHouse > 3 && Math.Abs(land.GroundHeight(arrive.x, arrive.y) - land.GroundHeight(stop.position.x, stop.position.y)) < 0.05, "arrival point is on level ground, " + nearestHouse.ToString("F0") + " m from the nearest house");

    float kerb = map.roads.Min(r => Gap(MapSource.ToPoints(r.points), arrive, false) - r.width / 2); Check(kerb > 0.95f, "arrival point is off the road and its shoulder (" + kerb.ToString("F2") + " m to the tarmac)");
    var where0 = new Dictionary<string, int>(); double steep = 0; int cliffs = 0; string cliffAt = ""; for (int r = 1; r < 1025; r++) for (int c = 1; c < 1025; c++) { double dx = (h2[r, c] - h2[r, c - 1]) * TerrainData.Last.size.y / 2.0, dy = (h2[r, c] - h2[r - 1, c]) * TerrainData.Last.size.y / 2.0, g1 = Math.Sqrt(dx * dx + dy * dy); if (g1 > 1) { cliffs++; string cell0 = Math.Floor((map.minX + c * 2) / 30) * 30 + "," + Math.Floor((map.minZ + r * 2) / 30) * 30; where0.TryGetValue(cell0, out int old0); where0[cell0] = old0 + 1; } if (g1 > steep) { steep = g1; cliffAt = (map.minX + c * 2) + "," + (map.minZ + r * 2); } } double degrees = Math.Atan(steep) * 180 / Math.PI; Console.WriteLine("      " + cliffs + " spots of 2 m steeper than 45 degrees, steepest at " + cliffAt); Console.WriteLine("      " + string.Join("  ", where0.OrderByDescending(w => w.Value).Take(25).Select(w => w.Key + ":" + w.Value))); /* banks below single houses at the edge of the old mound, looked at in pictures */ Check(cliffs < 60, "hardly any slope is too steep to climb (" + cliffs + " spots, steepest " + degrees.ToString("F0") + " degrees)");

    // Can the player walk everywhere? Half-metre grid, houses grown by the player's radius, flood filled from the arrival point.
    const float cell = 0.5f, radius = 0.33f; int size = (int)(map.Bounds.width / cell); var state = new byte[size * size]; float ox = map.minX, oz = map.minZ; int margin = (int)(8.5f / cell);
    var outlines = map.buildings.Select(b => MapSource.ToPoints(b.points)).ToList(); foreach (var o in outlines) { int x0 = (int)((o.Min(p => p.x) - radius - ox) / cell), x1 = (int)((o.Max(p => p.x) + radius - ox) / cell) + 1, z0 = (int)((o.Min(p => p.y) - radius - oz) / cell), z1 = (int)((o.Max(p => p.y) + radius - oz) / cell) + 1; for (int z = Math.Max(0, z0); z <= Math.Min(size - 1, z1); z++) for (int x = Math.Max(0, x0); x <= Math.Min(size - 1, x1); x++) { var p = new Vector2(ox + (x + 0.5f) * cell, oz + (z + 0.5f) * cell); if (Polygon.Contains(o, p) || Gap(o, p, true) < radius) state[z * size + x] = 1; } }
    var things = Enumerable.Range(0, houses.Length).SelectMany(h => BuildingMesh.Blocks(houses[h]).Skip(1).Select(b => b.outline)).ToList(); int otlas = things.Count; int tooLow = 0; foreach (var house in houses) foreach (var over in BuildingMesh.Overhangs(house)) { float under = house.Floor + over.bottom, ground = over.outline.Max(p => land.SurfaceHeight(p.x, p.y)); if (under - ground < 1.8f) { things.Add(over.outline); tooLow++; } } Console.WriteLine("      " + tooLow + " eaves and slabs are too low to walk under"); things.AddRange(map.treePlatforms.Select(p => MapPrefabBuilder.TreePlatformRim(p))); things.AddRange(MapSource.ToPoints(map.poles).Select(p => new List<Vector2> { p + new Vector2(-0.11f, -0.11f), p + new Vector2(-0.11f, 0.11f), p + new Vector2(0.11f, 0.11f), p + new Vector2(0.11f, -0.11f) }));
    foreach (var o in things) { int x0 = (int)((o.Min(p => p.x) - radius - ox) / cell), x1 = (int)((o.Max(p => p.x) + radius - ox) / cell) + 1, z0 = (int)((o.Min(p => p.y) - radius - oz) / cell), z1 = (int)((o.Max(p => p.y) + radius - oz) / cell) + 1; for (int z = Math.Max(0, z0); z <= Math.Min(size - 1, z1); z++) for (int x = Math.Max(0, x0); x <= Math.Min(size - 1, x1); x++) { var p = new Vector2(ox + (x + 0.5f) * cell, oz + (z + 0.5f) * cell); if (Polygon.Contains(o, p) || Gap(o, p, true) < radius) state[z * size + x] = 1; } }
    { string inAt = ""; int inHouse = things.Where((o, n) => (n < otlas || n >= otlas + tooLow) && o.Any(p => { for (int h = 0; h < outlines.Count; h++) if ((outlines[h][0] - p).sqrMagnitude < 10000 && Polygon.Contains(outlines[h], p) && Gap(outlines[h], p, true) > 0.15f) { inAt += " | " + n + " " + p.x.ToString("F1") + "," + p.y.ToString("F1") + " " + Gap(outlines[h], p, true).ToString("F2"); return true; } return false; })).Count(), onRoad = things.Count(o => map.roads.Any(r => { var l = MapSource.ToPoints(r.points); return (l[0] - o[0]).sqrMagnitude < 4e6f && o.Any(p => Gap(l, p, false) < r.width / 2 - 0.3f); })); Check(inHouse == 0, "no platform or pole stands in a house (" + inHouse + " of " + things.Count + ", " + otlas + " platforms in front of houses)" + inAt); Console.WriteLine("      " + onRoad + " of them reach more than 0.3 m into a road or lane"); }
    for (int z = 0; z < size; z++) for (int x = 0; x < size; x++) if (x < margin || z < margin || x >= size - margin || z >= size - margin) state[z * size + x] = 1;
    int open = state.Count(v => v == 0); var queue = new int[size * size]; int head = 0, tail = 0; int first = (int)((arrive.y - oz) / cell) * size + (int)((arrive.x - ox) / cell); state[first] = 2; queue[tail++] = first; while (head < tail) { int at0 = queue[head++]; foreach (int step in new[] { 1, -1, size, -size }) if (state[at0 + step] == 0) { state[at0 + step] = 2; queue[tail++] = at0 + step; } }
    int touch = outlines.Count(o => { for (int i = 0; i < o.Count; i++) { Vector2 a = o[i], d = o[(i + 1) % o.Count] - a; int k = Math.Max(1, (int)d.magnitude); for (int s = 0; s <= k; s++) for (int dz = -3; dz <= 3; dz++) for (int dx = -3; dx <= 3; dx++) { int x = (int)((a.x + d.x * s / k - ox) / cell) + dx, z = (int)((a.y + d.y * s / k - oz) / cell) + dz; if (x >= 0 && z >= 0 && x < size && z < size && state[z * size + x] == 2) return true; } } return false; });
    Check(tail > open * 0.99, "the player can walk to " + (100.0 * tail / open).ToString("F2") + "% of all open ground from the bus stop"); Check(touch >= outlines.Count * 0.97, "the player can walk up to " + touch + " of " + outlines.Count + " houses");

    var place = new MapDefinition { originLatitude = 23.5041816, originLongitude = 76.4075088 }; var spot = new Vector3(-578.99f, 0, 83.93f);
    Check(place.StreetViewLink(spot, -47f) == "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=23.504939%2C76.401840&heading=313", "Street View link " + place.StreetViewLink(spot, -47f));
    Check(place.SatelliteLink(spot) == "https://www.google.com/maps/@?api=1&map_action=map&center=23.504939%2C76.401840&zoom=19&basemap=satellite", "satellite link " + place.SatelliteLink(spot));
    // Level crossings: the deck must clear the rails and start at road height.
    foreach (var g in items.Where(i => i.name.StartsWith("Road_crossing_"))) { var ys = g.GetComponent<MeshFilter>().sharedMesh.v.Select(p => p.y - land.SurfaceHeight(p.x, p.z)).Where(y => y > 0.02f).ToList(); Check(Math.Abs(ys.Max() - 0.71f) < 0.06f && Math.Abs(ys.Min() - 0.08f) < 0.06f, g.name + " rises from " + ys.Min().ToString("F2") + " to " + ys.Max().ToString("F2") + " m, rails at 0.72 m"); }
    var all = map.buildings.Select(b => MapSource.ToPoints(b.points)).ToList(); int turned = 0, none = 0, several = 0, blocked = 0, far = 0; float farthest = 0; var where = "";
    for (int h = 0; h < all.Count; h++) { var b = map.buildings[h]; var cw = Polygon.Clockwise(all[h]); if ((cw[0] - all[h][0]).magnitude > 1e-4f || (cw[1] - all[h][1]).magnitude > 1e-4f) turned++;
      var m = new MeshBuffer(); BuildingMesh.AppendDetailed(m, houses[h]); int doors = 0;
      for (int i = 0; i < m.Triangles.Count; i += 3) { int[] v = { m.Triangles[i], m.Triangles[i + 1], m.Triangles[i + 2] }; if (Math.Abs(m.Normals[v[0]].y) > 0.5f || !v.All(k => m.Uvs[k].x > 0.25f && m.Uvs[k].x < 0.375f || m.Uvs[k].x > 0.625f && m.Uvs[k].x < 0.75f)) continue; var low = v.Where(k => Math.Abs(m.Vertices[k].y) < 0.001f).ToList(); if (low.Count != 2) continue; doors++;
        var mid = new Vector2((m.Vertices[low[0]].x + m.Vertices[low[1]].x) / 2, (m.Vertices[low[0]].z + m.Vertices[low[1]].z) / 2); var outside = mid + new Vector2(m.Normals[v[0]].x, m.Normals[v[0]].z) * 0.6f;
        if (all.Where((o, k) => k != h && (o[0] - mid).sqrMagnitude < 10000).Any(o => Polygon.Contains(o, outside))) { blocked++; where += " | " + mid.x.ToString("F1") + "," + mid.y.ToString("F1"); }
        if (b.door.Length == 2) { var w0 = houses[h].Start(houses[h].Front); var dir = (houses[h].End(houses[h].Front) - w0).normalized; float along0 = Vector2.Dot(new Vector2(b.door[0], b.door[1]) - w0, dir), away = Math.Abs(Mathf.Clamp(along0, 0, houses[h].Length(houses[h].Front)) - Vector2.Dot(mid - w0, dir)); if (away > 2f) far++; farthest = Math.Max(farthest, away); } }
      if (doors == 0) none++; if (doors > 1) several++; }
    Check(turned == 0, "outlines are clockwise, so the list of open walls fits (" + turned + " turned)"); Check(several == 0, "no house has more than one front door (" + several + ")"); Check(blocked < 8, blocked + " front doors open against the next house" + where); Check(none < all.Count * 0.1, none + " houses have no wall with room for a door"); Check(far < 5, "front doors are where the lane finder put them (" + far + " more than 2 m along the wall, at most " + farthest.ToString("F1") + " m)");
    CheckLamps(houses, land);
    CheckTemples(map, houses, land);
    // What the map builder hands to the scripts of the game.
    var spots0 = Only<SoundSpots>(); int bells = map.temples.Count(t => t.kind != TempleMesh.Wayside); Check(spots0.trees.Length == map.trees.Length / 4 && spots0.houses.Length == map.buildings.Length && spots0.temples.Length == bells, "sounds can come from " + spots0.trees.Length + " trees, " + spots0.houses.Length + " houses and " + spots0.temples.Length + " temples with a bell");
    var perches = Only<BirdPerches>().spots; int close = perches.Count(p => p.y - land.GroundHeight(p.x, p.z) < 2f); Check(perches.Length > 500 && close == 0, "birds can sit in " + perches.Length + " places high above the ground (" + close + " below 2 m)");
    Console.WriteLine("      floors 1/2/3: " + string.Join("/", new[] { 1, 2, 3 }.Select(n => map.buildings.Count(b => b.floors == n))));
    Console.WriteLine(failed == 0 ? "ALL CHECKS PASSED" : failed + " CHECKS FAILED"); return failed; }

  static T Only<T>() where T : Component, new() => GameObject.All.Select(item => item.GetComponent<T>()).Single(part => part != null);

  /// <summary>Unity's lights get 1 divided by the square of the distance weaker. Where more than about 1.3 of the light arrives, a white wall loses its texture.</summary>
  static void CheckLamps(House[] houses, LandUse land)
  {
    var lights = Only<NightLights>();
    int count = lights.positions.Length;
    Check(count > 0 && new[] { lights.reaches.Length, lights.lightPositions.Length, lights.strengths.Length }.All(length => length == count), "each of the " + count + " lamps has its light");
    Check(lights.windows.Length == NightLightBuilder.WindowGroups && lights.windows.All(window => !window.enabled), "the windows are dark in the editor, where it is day");

    foreach (bool isDoor in new[] { true, false })
    {
      int lamps = 0, tooBright = 0;
      float most = 0f, darkest = float.MaxValue;
      for (int i = 0; i < count; i++)
      {
        float reach = lights.reaches[i];
        if (reach != (isDoor ? NightLightBuilder.DoorReach : NightLightBuilder.StreetReach)) continue;

        Vector3 light = lights.lightPositions[i];
        float brightest = houses.Where(house => (Polygon.Nearest(house.Outline, new Vector2(light.x, light.z)) - new Vector2(light.x, light.z)).magnitude < reach).Select(house => BrightestSpot(house, light, lights.strengths[i])).DefaultIfEmpty(0f).Max();
        float above = light.y - land.SurfaceHeight(light.x, light.z);
        lamps++;
        most = Math.Max(most, brightest);
        darkest = Math.Min(darkest, lights.strengths[i] / (above * above));
        if (brightest > 1.3f) tooBright++;
      }

      if (isDoor) Check(lamps > 0 && tooBright == 0, "no bulb above a door turns a wall white (" + lamps + " bulbs, at most " + most.ToString("F2") + " on a wall, at least " + darkest.ToString("F2") + " on the ground)");
      else Console.WriteLine("      " + tooBright + " of " + lamps + " lamps on poles make a part of a wall beside them white");
    }

    int inTemples = 0;
    float mostInTemples = 0f;
    foreach (var temple in MapPrefabBuilder.Temples)
    {
      int[] own = temple.Mesh.Lamps.Select(lamp => Array.FindIndex(lights.positions, position => (position - temple.ToMap(lamp.Position)).magnitude < 0.001f)).ToArray();
      inTemples += own.Length;
      mostInTemples = Math.Max(mostInTemples, BrightestSpotOfTemple(temple, own));
    }

    Check(inTemples > 0 && mostInTemples <= 1.3f, "no lamp of a temple turns a part of it white (" + inTemples + " lamps, at most " + mostInTemples.ToString("F2") + ")");

    float BrightestSpot(House house, Vector3 light, float strength)
    {
      float best = 0f;
      for (int wall = 0; wall < house.Outline.Count; wall++)
      {
        Vector2 out2 = house.Outwards(wall);
        int pieces = Mathf.CeilToInt(house.Length(wall) / 0.25f);
        for (int i = 0; i <= pieces; i++)
        {
          Vector2 spot = Vector2.Lerp(house.Start(wall), house.End(wall), (float)i / pieces);
          for (float height = 0f; height < house.WallHeight + house.Parapet; height += 0.25f)
          {
            Vector3 way = light - new Vector3(spot.x, house.Floor + height, spot.y);
            best = Math.Max(best, strength * (way.x * out2.x + way.z * out2.y) / (float)Math.Pow(way.magnitude, 3));
          }
        }
      }

      return best;
    }

    float BrightestSpotOfTemple(MapPrefabBuilder.PlacedTemple temple, int[] own)
    {
      const float step = 0.1f;
      MeshBuffer mesh = temple.Mesh.Painted;
      // The small shrine has no floor of its own. It stands on the platform around a tree.
      float best = own.Max(i => LightAt(new Vector3(lights.lightPositions[i].x, temple.Place.y, lights.lightPositions[i].z), Vector3.up));
      for (int i = 0; i < mesh.Triangles.Count; i += 3)
      {
        Vector3 a = temple.ToMap(mesh.Vertices[mesh.Triangles[i]]), b = temple.ToMap(mesh.Vertices[mesh.Triangles[i + 1]]), c = temple.ToMap(mesh.Vertices[mesh.Triangles[i + 2]]);
        Vector3 normal = temple.Turn(mesh.Normals[mesh.Triangles[i]]);
        int pieces = Mathf.CeilToInt(Math.Max((b - a).magnitude, Math.Max((c - a).magnitude, (c - b).magnitude)) / step);
        for (int k = 0; k <= pieces; k++)
        {
          for (int n = 0; n <= pieces - k; n++) best = Math.Max(best, LightAt(a + (b - a) * ((float)k / pieces) + (c - a) * ((float)n / pieces), normal));
        }
      }

      return best;

      // All lamps of the temple together. They cast no shadows.
      float LightAt(Vector3 spot, Vector3 normal) => own.Sum(i =>
      {
        Vector3 way = lights.lightPositions[i] - spot;
        return lights.strengths[i] * Math.Max(0f, Vector3.Dot(way, normal)) / (float)Math.Pow(way.magnitude, 3);
      });
    }
  }

  static void CheckTemples(MapSource map, House[] houses, LandUse land)
  {
    int inHouse = 0, inRoad = 0, buried = 0;
    foreach (var temple in MapPrefabBuilder.Temples)
    {
      foreach ((List<Vector2> outline, float bottom, float top) in temple.Mesh.Blocks)
      {
        List<Vector2> corners = outline.ConvertAll((Vector2 corner) => { Vector3 spot = temple.ToMap(new Vector3(corner.x, 0f, corner.y)); return new Vector2(spot.x, spot.z); });
        if (houses.Any(house => corners.Any(corner => Polygon.Contains(house.Outline, corner)) || house.Outline.Any(corner => Polygon.Contains(corners, corner)))) inHouse++;
        if (map.roads.Any(road => corners.Any(corner => Gap(MapSource.ToPoints(road.points), corner, false) < road.width / 2))) inRoad++;
        if (corners.Any(corner => land.GroundHeight(corner.x, corner.y) > temple.Place.y + top)) buried++;
      }
    }

    Check(MapPrefabBuilder.Temples.Count == map.temples.Length && inHouse + inRoad + buried == 0, "the " + map.temples.Length + " temples stand free (" + inHouse + " parts in a house, " + inRoad + " on a road, " + buried + " below the ground)");
  }
}
