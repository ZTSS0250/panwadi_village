using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi
{
    /// <summary>
    /// The lights of the village at night: the glass of the lamps and its glow, lit windows, and real light around the lamps nearest to the camera.
    /// Keep in step with src/lamps.js of the phone preview.
    /// </summary>
    public sealed class NightLights : MonoBehaviour
    {
        /// <summary>So many lamps light up the ground and the walls at the same time. The render pipeline has to allow as many for each object.</summary>
        public const int LightCount = 4;

        // Metres. Lamps on poles reach further than bulbs, and glow in a larger ring.
        const float StreetReach = 10f, StreetGlow = 4.2f, BulbGlow = 2.2f;
        // Where the light of a lamp begins further away than this, nobody misses it.
        const float Farthest = 40f;
        // A lamp gets weaker over so many metres before it loses its light to a nearer one.
        const float FadeOver = 4f;

        static readonly Color GlassByDay = new Color32(0xb9, 0xb9, 0xb2, 0xff);
        static readonly Color GlassAtNight = new Color32(0xff, 0xf0, 0xd2, 0xff);
        static readonly Color LampLight = new Color32(0xff, 0xdf, 0xae, 0xff);

        // People switch the light on one after the other, and go to bed one after the other:
        // for each group of windows the darkness at which it is lit, and the hours between which it is dark.
        static readonly (float from, float darkFrom, float darkTo)[] WindowHours = { (0.45f, 24f, 0f), (0.7f, 23.2f, 4.9f), (0.9f, 21.8f, 5.6f) };

        static readonly int BaseColor = Shader.PropertyToID("_BaseColor");
        static readonly int Strength = Shader.PropertyToID("_Strength");

        [Tooltip("Where each lamp hangs, and how many metres around it are lit.")]
        [SerializeField] Vector3[] positions;
        [SerializeField] float[] reaches;
        [Tooltip("Where the real light of each lamp stands, and how strong it is. Near a wall or a ceiling it is not in the lamp itself, or it would turn them white.")]
        [SerializeField] Vector3[] lightPositions;
        [SerializeField] float[] strengths;
        [SerializeField] MeshRenderer lampGlass;
        [SerializeField] MeshRenderer[] windows;

        [Header("Set in the village scene")]
        [SerializeField] DayCycle day;
        [Tooltip("The camera.")]
        [SerializeField] Transform viewer;
        [Tooltip("Uses the shader \"Panwadi/Lamp Glow\".")]
        [SerializeField] Material glowMaterial;

        readonly Light[] lights = new Light[LightCount];
        // The lamps nearest to the camera, and one more.
        readonly int[] nearest = new int[LightCount + 1];
        readonly float[] distances = new float[LightCount + 1];
        MeshRenderer glow;
        MaterialPropertyBlock properties;
        float shownDarkness = -1f;

        /// <summary>Called by the map builder with everything that shines.</summary>
        public void SetUp(Vector3[] positions, float[] reaches, Vector3[] lightPositions, float[] strengths, MeshRenderer lampGlass, MeshRenderer[] windows)
        {
            this.positions = positions;
            this.reaches = reaches;
            this.lightPositions = lightPositions;
            this.strengths = strengths;
            this.lampGlass = lampGlass;
            this.windows = windows;
        }

        void Awake()
        {
            properties = new MaterialPropertyBlock();
            glow = CreateGlow();
            for (int i = 0; i < LightCount; i++) lights[i] = CreateLight();
        }

        void LateUpdate()
        {
            float darkness = day.Darkness, hour = day.Hour;
            for (int i = 0; i < windows.Length; i++)
            {
                (float from, float darkFrom, float darkTo) = WindowHours[i];
                windows[i].enabled = darkness > from && hour <= darkFrom && hour >= darkTo;
            }

            // By day nothing else changes.
            if (darkness == 0f && shownDarkness == 0f) return;

            shownDarkness = darkness;
            properties.SetColor(BaseColor, Color.Lerp(GlassByDay.linear, GlassAtNight.linear, darkness).gamma);
            properties.SetFloat(Strength, darkness);
            lampGlass.SetPropertyBlock(properties);
            glow.SetPropertyBlock(properties);
            glow.enabled = darkness > 0f;
            PlaceLights(darkness);
        }

        /// <summary>
        /// Gives the lights to the nearest lamps. A light is dark at the moment when it goes from one lamp to another, because at that moment both are equally far away.
        /// </summary>
        void PlaceLights(float darkness)
        {
            FindNearest(viewer.position);
            // The last one found gets no light. It only says how close the others are to losing theirs.
            float limit = distances[LightCount];
            for (int i = 0; i < LightCount; i++)
            {
                float share = darkness * Mathf.Clamp01((limit - distances[i]) / FadeOver);
                lights[i].enabled = share > 0f;
                if (share == 0f) continue;

                int lamp = nearest[i];
                lights[i].transform.position = lightPositions[lamp];
                lights[i].range = reaches[lamp];
                // Unity divides by the square of the distance.
                lights[i].intensity = strengths[lamp] * share;
            }
        }

        /// <summary>Sorts the lamps by how far away their light begins, but only as many as needed.</summary>
        void FindNearest(Vector3 eye)
        {
            for (int i = 0; i <= LightCount; i++) distances[i] = Farthest;

            for (int lamp = 0; lamp < positions.Length; lamp++)
            {
                float distance = Vector3.Distance(positions[lamp], eye) - reaches[lamp];
                if (distance >= distances[LightCount]) continue;

                int rank = LightCount;
                for (; rank > 0 && distances[rank - 1] > distance; rank--)
                {
                    distances[rank] = distances[rank - 1];
                    nearest[rank] = nearest[rank - 1];
                }

                distances[rank] = distance;
                nearest[rank] = lamp;
            }
        }

        Light CreateLight()
        {
            var light = new GameObject("Lamp_light").AddComponent<Light>();
            light.transform.SetParent(transform, false);
            light.type = LightType.Point;
            light.color = LampLight;
            light.shadows = LightShadows.None;
            light.enabled = false;
            return light;
        }

        /// <summary>One square for each lamp. The shader turns it to the camera and gives it its size.</summary>
        MeshRenderer CreateGlow()
        {
            var corners = new Vector3[positions.Length * 4];
            // -1 to 1 across the square, and its width in metres.
            var places = new Vector3[positions.Length * 4];
            var triangles = new int[positions.Length * 6];
            for (int lamp = 0; lamp < positions.Length; lamp++)
            {
                int first = lamp * 4;
                float width = reaches[lamp] > StreetReach ? StreetGlow : BulbGlow;
                for (int corner = 0; corner < 4; corner++) corners[first + corner] = positions[lamp];
                places[first] = new Vector3(-1f, -1f, width);
                places[first + 1] = new Vector3(-1f, 1f, width);
                places[first + 2] = new Vector3(1f, 1f, width);
                places[first + 3] = new Vector3(1f, -1f, width);
                triangles[lamp * 6] = triangles[lamp * 6 + 3] = first;
                triangles[lamp * 6 + 1] = first + 1;
                triangles[lamp * 6 + 2] = triangles[lamp * 6 + 4] = first + 2;
                triangles[lamp * 6 + 5] = first + 3;
            }

            var mesh = new Mesh { name = "Lamp_glow", vertices = corners };
            mesh.SetUVs(0, places);
            mesh.triangles = triangles;

            var item = new GameObject("Lamp_glow");
            item.transform.SetParent(transform, false);
            item.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = item.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = glowMaterial;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            return renderer;
        }
    }
}
