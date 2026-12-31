using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

namespace Panwadi.EditorTools
{
    /// <summary>Small helpers shared by the project builders.</summary>
    static class EditorAssets
    {
        public static T Load<T>(string path) where T : Object
        {
            var asset = AssetDatabase.LoadAssetAtPath<T>(path);
            if (asset == null) throw new FileNotFoundException($"Expected a {typeof(T).Name} at {path}.", path);
            return asset;
        }

        public static bool Exists(string path) => AssetDatabase.LoadMainAssetAtPath(path) != null;

        /// <summary>Loads the asset, or creates it with default values the first time.</summary>
        public static T LoadOrCreate<T>(string path) where T : ScriptableObject
        {
            var asset = AssetDatabase.LoadAssetAtPath<T>(path);
            if (asset != null) return asset;

            EnsureFolder(Path.GetDirectoryName(path));
            asset = ScriptableObject.CreateInstance<T>();
            AssetDatabase.CreateAsset(asset, path);
            return asset;
        }

        public static void EnsureFolder(string folder)
        {
            folder = folder.Replace('\\', '/');
            if (AssetDatabase.IsValidFolder(folder)) return;

            string parent = Path.GetDirectoryName(folder).Replace('\\', '/');
            EnsureFolder(parent);
            AssetDatabase.CreateFolder(parent, Path.GetFileName(folder));
        }

        /// <summary>Saves a scene object as a prefab, removes it from the open scene and returns the prefab.</summary>
        public static GameObject SaveAsPrefab(GameObject source, string path)
        {
            EnsureFolder(Path.GetDirectoryName(path));
            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(source, path, out bool saved);
            Object.DestroyImmediate(source);
            if (!saved) throw new InvalidOperationException($"Unity could not save the prefab {path}.");
            return prefab;
        }

        /// <summary>Fills private [SerializeField] references, and fails loudly if a field was renamed or has another type.</summary>
        public static void SetReferences(Object target, params (string field, Object value)[] references)
        {
            var serialized = new SerializedObject(target);
            foreach ((string field, Object value) in references)
            {
                SerializedProperty property = serialized.FindProperty(field);
                if (property == null) throw new MissingFieldException(target.GetType().Name, field);
                property.objectReferenceValue = value;
                if (property.objectReferenceValue != value)
                {
                    throw new InvalidOperationException($"{target.GetType().Name}.{field} does not accept a {value.GetType().Name}.");
                }
            }

            serialized.ApplyModifiedPropertiesWithoutUndo();
        }
    }
}
