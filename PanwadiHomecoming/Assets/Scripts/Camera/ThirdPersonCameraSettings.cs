using UnityEngine;

namespace Panwadi
{
    [CreateAssetMenu(menuName = "Panwadi/Third Person Camera Settings", fileName = "ThirdPersonCameraSettings")]
    public sealed class ThirdPersonCameraSettings : ScriptableObject
    {
        [Header("Framing (metres)")]
        [Min(0.5f)] public float distance = 3.6f;
        [Min(0f)] public float pivotHeight = 1.5f;
        [Tooltip("How far the camera sits to the character's right.")]
        public float shoulderOffset = 0.35f;
        [Range(0f, 0.3f)] public float followSmoothTime = 0.05f;

        [Header("Pitch (degrees, positive looks down)")]
        [Range(-60f, 0f)] public float minPitch = -25f;
        [Range(0f, 85f)] public float maxPitch = 60f;
        public float startPitch = 12f;

        [Header("Walls and houses")]
        [Range(0.05f, 0.5f)] public float collisionRadius = 0.2f;
        [Min(0.1f)] public float minDistance = 0.1f;
        [Tooltip("With the camera closer than this the character is hidden, so the view stays clear.")]
        [Min(0f)] public float hideDistance = 0.8f;
        [Tooltip("Seconds to ease back out after a wall stops blocking the view.")]
        [Range(0f, 1f)] public float returnSmoothTime = 0.25f;
    }
}
