using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi.EditorTools
{
    /// <summary>Builds the two particle systems of the rain. They send nothing out by themselves: Rain decides where each drop starts and how far it falls.</summary>
    static class RainBuilder
    {
        // Metres.
        const float DropWidth = 0.0065f, SplashWidth = 0.18f;
        // A drop is drawn as long as the way that it falls in this time.
        const float SecondsPerStreak = 0.042f;
        // A splash starts with this share of its size.
        const float FirstRing = 0.22f;

        public static void Create(WeatherController weather, Transform viewer)
        {
            // This object never moves. New drops start around the camera, and those in the air fall on where they are.
            var rain = new GameObject("Rain").AddComponent<Rain>();
            EditorAssets.SetReferences(rain, ("weather", weather), ("viewer", viewer), ("drops", CreateDrops(rain.transform)), ("splashes", CreateSplashes(rain.transform)));
        }

        static ParticleSystem CreateDrops(Transform parent)
        {
            ParticleSystem drops = CreateSystem("Drops", parent, Rain.MostAfterTurn, ArtAssets.RainDrop, out ParticleSystemRenderer renderer);
            ParticleSystem.MainModule main = drops.main;
            main.startSize = DropWidth;

            renderer.renderMode = ParticleSystemRenderMode.Stretch;
            renderer.velocityScale = SecondsPerStreak;
            renderer.lengthScale = 1f;
            return drops;
        }

        /// <summary>Rings that lie on the ground, grow and vanish.</summary>
        static ParticleSystem CreateSplashes(Transform parent)
        {
            ParticleSystem splashes = CreateSystem("Splashes", parent, Rain.MostSplashes, ArtAssets.RainSplash, out ParticleSystemRenderer renderer);
            ParticleSystem.MainModule main = splashes.main;
            main.startLifetime = Rain.SplashSeconds;
            main.startSpeed = 0f;
            main.startSize = SplashWidth;

            ParticleSystem.SizeOverLifetimeModule size = splashes.sizeOverLifetime;
            size.enabled = true;
            size.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, FirstRing, 1f, 1f));

            var vanishing = new Gradient();
            vanishing.SetKeys(
                new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) },
                new[] { new GradientAlphaKey(1f, 0f), new GradientAlphaKey(0f, 1f) });
            ParticleSystem.ColorOverLifetimeModule color = splashes.colorOverLifetime;
            color.enabled = true;
            color.color = vanishing;

            renderer.renderMode = ParticleSystemRenderMode.HorizontalBillboard;
            return splashes;
        }

        static ParticleSystem CreateSystem(string name, Transform parent, int most, Material material, out ParticleSystemRenderer renderer)
        {
            var system = new GameObject(name).AddComponent<ParticleSystem>();
            system.transform.SetParent(parent, false);

            ParticleSystem.MainModule main = system.main;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.maxParticles = most;
            // The drops start above the picture.
            main.cullingMode = ParticleSystemCullingMode.AlwaysSimulate;
            ParticleSystem.EmissionModule emission = system.emission;
            emission.enabled = false;
            ParticleSystem.ShapeModule shape = system.shape;
            shape.enabled = false;

            renderer = system.GetComponent<ParticleSystemRenderer>();
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            return system;
        }
    }
}
