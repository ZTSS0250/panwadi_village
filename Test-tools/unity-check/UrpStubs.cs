// Signatures copied from Unity-Technologies/Graphics 6000.3/staging, only the members the project uses.
using UnityEngine;
namespace UnityEngine.Rendering { public static class ResourceReloader { public static bool ReloadAllNullIn(System.Object container, string basePath) => false; } }
namespace UnityEngine.Rendering.Universal {
  public class PostProcessData : ScriptableObject { }
  public abstract class ScriptableRendererData : ScriptableObject { }
  public partial class UniversalRendererData : ScriptableRendererData { public PostProcessData postProcessData = null; }
  public partial class UniversalRenderPipelineAsset : RenderPipelineAsset {
    public static readonly string packagePath = "Packages/com.unity.render-pipelines.universal";
    public static UniversalRenderPipelineAsset Create(ScriptableRendererData rendererData = null) => null;
    public float renderScale { get; set; } public int msaaSampleCount { get; set; } public bool supportsHDR { get; set; }
    public bool supportsCameraDepthTexture { get; set; } public bool supportsCameraOpaqueTexture { get; set; }
    public int mainLightShadowmapResolution { get; set; } public float shadowDistance { get; set; } public int shadowCascadeCount { get; set; } public int maxAdditionalLightsCount { get; set; }
    public override RenderPipeline CreatePipeline() => null; }
  public enum SoftShadowQuality { UsePipelineSettings, Low, Medium, High }
  public partial class UniversalAdditionalLightData : MonoBehaviour { public SoftShadowQuality softShadowQuality { get; set; } } }
