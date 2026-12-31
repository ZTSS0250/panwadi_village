using UnityEngine;

namespace Panwadi
{
    /// <summary>Where birds can sit in the village. Part of the map prefab, so every rebuild of the map fills it in again.</summary>
    public sealed class BirdPerches : MonoBehaviour
    {
        [Tooltip("Tops of poles and points on wires, in world coordinates.")]
        [SerializeField] Vector3[] spots;

        public Vector3[] Spots => spots;

        public void SetUp(Vector3[] spots) => this.spots = spots;
    }
}
