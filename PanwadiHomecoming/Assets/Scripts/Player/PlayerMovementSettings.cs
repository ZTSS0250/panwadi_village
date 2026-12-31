using UnityEngine;

namespace Panwadi
{
    [CreateAssetMenu(menuName = "Panwadi/Player Movement Settings", fileName = "PlayerMovementSettings")]
    public sealed class PlayerMovementSettings : ScriptableObject
    {
        [Header("Speed (metres per second)")]
        [Min(0.1f)] public float walkSpeed = 1.6f;
        [Min(0.1f)] public float runSpeed = 4f;

        [Header("Response")]
        [Min(0.1f)] public float acceleration = 8f;
        [Min(0.1f)] public float deceleration = 12f;
        [Tooltip("Seconds the character takes to turn towards the movement direction.")]
        [Range(0.01f, 0.5f)] public float turnSmoothTime = 0.12f;

        [Header("Jump and gravity")]
        [Min(0f)] public float jumpHeight = 0.9f;
        [Tooltip("Metres per second squared, negative is down.")]
        public float gravity = -20f;
        [Tooltip("How long after leaving the ground the character still counts as standing on it.")]
        [Range(0f, 0.3f)] public float groundedGraceTime = 0.12f;
    }
}
