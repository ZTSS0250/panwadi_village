using System;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi.EditorTools
{
    /// <summary>Texture import settings and materials. A material that already exists is left alone, so it can be tuned by hand.</summary>
    static class ArtAssets
    {
        /// <summary>One picture for each model, with the same name.</summary>
        public const string PeopleTextures = "Assets/Textures/People", VehicleTextures = "Assets/Textures/Vehicles";

        const string EnvironmentTextures = "Assets/Textures/Environment";
        const string CharacterTextures = "Assets/Textures/Characters";
        const string UiTextures = "Assets/Textures/UI";
        const string MaterialFolder = "Assets/Materials";
        const string LitShader = "Universal Render Pipeline/Lit";
        // Cheaper lighting for everything that fills the screen.
        const string SimpleLitShader = "Universal Render Pipeline/Simple Lit";
        const string UnlitShader = "Universal Render Pipeline/Unlit";
        const string RainShader = "Panwadi/Rain";

        const float LeafCutoff = 0.4f;

        static readonly int BaseMap = Shader.PropertyToID("_BaseMap");
        static readonly int BaseColor = Shader.PropertyToID("_BaseColor");
        static readonly int BumpMap = Shader.PropertyToID("_BumpMap");
        static readonly int Smoothness = Shader.PropertyToID("_Smoothness");

        public static Material Buildings => Textured("Buildings", "building_atlas");
        public static Material Highway => Textured("Highway", "road_highway");
        public static Material VillageRoad => Textured("VillageRoad", "road_village");
        public static Material Lane => Textured("Lane", "road_lane");
        public static Material Ballast => Textured("Ballast", "rail_ballast");

        /// <summary>Leaves are pictures with holes, seen from both sides.</summary>
        public static Material Foliage => Material("Foliage", SimpleLitShader, material =>
        {
            material.SetTexture(BaseMap, EditorAssets.Load<Texture2D>($"{EnvironmentTextures}/foliage.png"));
            material.SetFloat("_AlphaClip", 1f);
            material.SetFloat("_Cutoff", LeafCutoff);
            material.SetFloat("_Cull", (float)CullMode.Off);
            material.EnableKeyword("_ALPHATEST_ON");
            material.renderQueue = (int)RenderQueue.AlphaTest;
            // Thousands of trees share a few meshes.
            material.enableInstancing = true;
        });

        public static Material BusStopSign => Textured("BusStopSign", "sign_bus_stop");
        public static Material Temple => Textured("Temple", "temple_atlas");
        /// <summary>Has the picture of the temples too, but waves in the wind. For that it must know where the cloth lies in the picture.</summary>
        public static Material Flag => Material("Flag", "Panwadi/Flag", material =>
        {
            Rect cloth = new TempleAtlas()["flag"];
            material.SetTexture("_Picture", EditorAssets.Load<Texture2D>($"{EnvironmentTextures}/temple_atlas.png"));
            material.SetFloat("_Left", cloth.xMin);
            material.SetFloat("_Width", cloth.width);
        });

        public static Material Steel => Plain("Steel", new Color(0.34f, 0.33f, 0.32f), 0.35f);
        public static Material Concrete => Textured("Concrete", "concrete");
        public static Material Cable => Plain("Cable", new Color(0.07f, 0.07f, 0.075f), 0.2f);
        public static Material Leather => Plain("Leather", new Color(0.27f, 0.15f, 0.08f), 0.15f);
        public static Material RiverWater => Plain("RiverWater", new Color(0.2f, 0.27f, 0.25f), 0.85f);
        /// <summary>The colour of the pond in the satellite picture of 14 December 2026.</summary>
        public static Material PondWater => Plain("PondWater", new Color(0.36f, 0.49f, 0.36f), 0.85f);

        public static Material TerrainSurface =>
            Material("Terrain", "Universal Render Pipeline/Terrain/Lit", material => { });

        /// <summary>DayCycle gives it the colours of the hour.</summary>
        public static Material Sky => Material("Sky", "Panwadi/Village Sky", material =>
            material.SetTexture("_Clouds", EditorAssets.Load<Texture2D>($"{EnvironmentTextures}/clouds.png")));

        /// <summary>The glass of all lamps. NightLights makes it shine in the dark, without changing this material.</summary>
        public static Material LampGlass => Material("LampGlass", UnlitShader, material => material.SetColor(BaseColor, new Color32(0xb9, 0xb9, 0xb2, 0xff)));

        public static Material LampGlow => Material("LampGlow", "Panwadi/Lamp Glow", material => { });

        /// <summary>Light of the rooms, added to the painted windows.</summary>
        public static Material WindowLight => Material("WindowLight", "Panwadi/Window Light", material =>
            material.SetTexture("_Picture", EditorAssets.Load<Texture2D>($"{EnvironmentTextures}/window_light.png")));

        public static Material RainDrop => Material("RainDrop", RainShader, material => { });

        /// <summary>The ring where a drop lands.</summary>
        public static Material RainSplash => Material("RainSplash", RainShader, material =>
        {
            material.SetFloat("_IsRing", 1f);
            material.SetFloat("_Brightness", 1.3f);
        });

        /// <summary>One for all birds. Their colours come with the meshes.</summary>
        public static Material Bird => ForMany("Bird", "Panwadi/Bird");

        /// <summary>One for all people. PeopleManager adds the picture of each figure.</summary>
        public static Material Person => ForMany("Person", "Panwadi/Person");

        /// <summary>One for all vehicles. VehicleRenderer adds the picture of each model.</summary>
        public static Material Vehicle => ForMany("Vehicle", "Panwadi/Vehicle");
        public static Material VehicleShadow => ForMany("VehicleShadow", "Panwadi/Vehicle Shadow");
        public static Material VehicleLamp => ForMany("VehicleLamp", "Panwadi/Vehicle Lamp");
        public static Material HeadlightBeam => ForMany("HeadlightBeam", "Panwadi/Headlight Beam");

        public static Material Character(string part) => Material($"Businessman_{part}", LitShader, material =>
        {
            material.SetTexture(BaseMap, EditorAssets.Load<Texture2D>($"{CharacterTextures}/Businessman/businessman_{part}_color.png"));
            material.SetTexture(BumpMap, EditorAssets.Load<Texture2D>($"{CharacterTextures}/Businessman/businessman_{part}_normal.png"));
            material.EnableKeyword("_NORMALMAP");
            material.SetFloat(Smoothness, 0.25f);
        });

        /// <summary>For the figure that casts his shadow. Of this shader only the shadow is used, because it keeps its full width.</summary>
        public static Material PlayerShadow => Material("PlayerShadow", "Panwadi/Vehicle", material => { });

        public static Sprite Icon(string name) => EditorAssets.Load<Sprite>($"{UiTextures}/ui_{name}.png");

        /// <summary>Ground textures in the order used by LandUse.GroundCover.</summary>
        public static TerrainLayer[] GroundLayers() => new[]
        {
            GroundLayer("ground_crop", 8f), GroundLayer("ground_soil", 8f), GroundLayer("ground_dirt", 6f), GroundLayer("ground_scrub", 8f)
        };

        public static void ConfigureTextures()
        {
            Configure(EnvironmentTextures, (importer, name) =>
            {
                bool repeats = name.StartsWith("ground_") || name.StartsWith("road_") || name.StartsWith("rail_") || name.StartsWith("concrete") || name.StartsWith("clouds");
                importer.wrapMode = repeats ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
                importer.anisoLevel = name.StartsWith("road_") || name.StartsWith("rail_") ? 6 : 2;
                if (name.StartsWith("clouds"))
                {
                    // Not a colour but the thickness of the clouds. The sky stretches it a lot, which shows the blocks of a strong compression.
                    importer.sRGBTexture = false;
                    importer.textureCompression = TextureImporterCompression.CompressedHQ;
                }

                if (!name.StartsWith("foliage")) return;
                importer.alphaIsTransparency = true;
                // Without this, trees get thinner the further away they are.
                importer.mipMapsPreserveCoverage = true;
                importer.alphaTestReferenceValue = LeafCutoff;
            });

            Configure(UiTextures, (importer, name) =>
            {
                importer.textureType = TextureImporterType.Sprite;
                importer.spriteImportMode = SpriteImportMode.Single;
                importer.alphaIsTransparency = true;
                importer.mipmapEnabled = false;
            });

            Configure(CharacterTextures, (importer, name) =>
            {
                if (name.EndsWith("_normal.png")) importer.textureType = TextureImporterType.NormalMap;
                importer.maxTextureSize = 1024;
            });

            Configure(VehicleTextures, (importer, name) => FitToModel(importer));

            Configure(PeopleTextures, (importer, name) =>
            {
                FitToModel(importer);
                // Clothes are stored as masks at half brightness, so the faults of a strong compression would show twice as much.
                importer.textureCompression = TextureImporterCompression.CompressedHQ;
            });
        }

        /// <summary>The picture of a model never repeats and has no holes.</summary>
        static void FitToModel(TextureImporter importer)
        {
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.anisoLevel = 2;
            importer.alphaSource = TextureImporterAlphaSource.None;
            // Some are 640 or 768 dots wide. Unity would stretch them to a power of two.
            importer.npotScale = TextureImporterNPOTScale.None;
        }

        static void Configure(string folder, Action<TextureImporter, string> apply)
        {
            foreach (string guid in AssetDatabase.FindAssets("t:Texture2D", new[] { folder }))
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                var importer = (TextureImporter)AssetImporter.GetAtPath(path);
                apply(importer, System.IO.Path.GetFileName(path));
                importer.SaveAndReimport();
            }
        }

        static Material Textured(string name, string texture) => Material(name, SimpleLitShader, material =>
            material.SetTexture(BaseMap, EditorAssets.Load<Texture2D>($"{EnvironmentTextures}/{texture}.png")));

        static Material Plain(string name, Color color, float smoothness) => Material(name, LitShader, material =>
        {
            material.SetColor(BaseColor, color);
            material.SetFloat(Smoothness, smoothness);
        });

        /// <summary>For things that are drawn many at a time.</summary>
        static Material ForMany(string name, string shaderName) => Material(name, shaderName, material => material.enableInstancing = true);

        static Material Material(string name, string shaderName, Action<Material> configure)
        {
            string path = $"{MaterialFolder}/{name}.mat";
            var material = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (material != null) return material;

            Shader shader = Shader.Find(shaderName);
            if (shader == null) throw new InvalidOperationException($"Shader \"{shaderName}\" was not found. Check that the Universal RP package is installed.");

            EditorAssets.EnsureFolder(MaterialFolder);
            material = new Material(shader);
            configure(material);
            AssetDatabase.CreateAsset(material, path);
            return material;
        }

        static TerrainLayer GroundLayer(string texture, float metresPerRepeat)
        {
            string path = $"{MaterialFolder}/Terrain/{texture}.terrainlayer";
            var layer = AssetDatabase.LoadAssetAtPath<TerrainLayer>(path);
            if (layer != null) return layer;

            EditorAssets.EnsureFolder($"{MaterialFolder}/Terrain");
            layer = new TerrainLayer
            {
                diffuseTexture = EditorAssets.Load<Texture2D>($"{EnvironmentTextures}/{texture}.png"),
                tileSize = new Vector2(metresPerRepeat, metresPerRepeat),
                // By default the alpha of the texture counts as smoothness, and the ground would shine like wet glass on Android.
                smoothnessSource = TerrainLayerSmoothnessSource.Constant,
                smoothness = 0f
            };
            AssetDatabase.CreateAsset(layer, path);
            return layer;
        }
    }
}
