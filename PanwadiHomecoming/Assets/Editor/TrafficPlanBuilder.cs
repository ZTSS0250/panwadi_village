using System;
using System.IO;
using UnityEditor;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Makes the traffic plan of the game from the part "traffic" of the map file.</summary>
    static class TrafficPlanBuilder
    {
        public const string PlanPath = "Assets/Maps/PanwadiTraffic.asset";

        const string DataPath = "Assets/Maps/panwadi_map.json";

        /// <summary>Everything else in the file belongs to MapSource.</summary>
        [Serializable]
        sealed class MapFile
        {
            public TrafficPart traffic;
        }

        [Serializable]
        sealed class TrafficPart
        {
            public TrafficPlan.Route[] routes;
            public TrafficPlan.Narrow[] narrows;
            public TrafficPlan.Join[] joins;
            public TrafficPlan.Parked[] parked;
        }

        public static void Build()
        {
            if (!File.Exists(DataPath)) throw new FileNotFoundException($"{DataPath} is missing. Run: node Tools/map/build-map.mjs", DataPath);

            TrafficPart traffic = JsonUtility.FromJson<MapFile>(File.ReadAllText(DataPath)).traffic;
            if (traffic?.routes == null || traffic.routes.Length == 0) throw new InvalidDataException($"{DataPath} is from an older version. Run: node Tools/map/build-map.mjs");

            var plan = EditorAssets.LoadOrCreate<TrafficPlan>(PlanPath);
            plan.routes = traffic.routes;
            plan.narrows = traffic.narrows;
            plan.joins = traffic.joins;
            plan.parked = traffic.parked;
            EditorUtility.SetDirty(plan);
            AssetDatabase.SaveAssets();
            Debug.Log($"Panwadi traffic plan built: {plan.routes.Length} routes, {plan.narrows.Length} narrow places, {plan.parked.Length} parked vehicles.");
        }
    }
}
