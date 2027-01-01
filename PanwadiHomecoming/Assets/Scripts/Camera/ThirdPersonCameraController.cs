using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace Panwadi
{
    /// <summary>Over-the-shoulder camera that the player rotates freely and that never passes through walls.</summary>
    public sealed class ThirdPersonCameraController : MonoBehaviour
    {
        [SerializeField] ThirdPersonCameraSettings settings;
        [SerializeField] MobileInputManager input;
        [SerializeField] Transform target;
        [Tooltip("Layers that block the camera. The player must not be on any of them.")]
        [SerializeField] LayerMask obstacles = Physics.DefaultRaycastLayers;

        float yaw;
        float pitch;
        float distance;
        float distanceVelocity;
        Vector3 pivot;
        Vector3 pivotVelocity;
        Renderer[] targetRenderers;
        // How each of them casts its shadow while he is seen.
        ShadowCastingMode[] targetShadows;
        bool targetHidden;

        void Awake()
        {
            targetRenderers = target.GetComponentsInChildren<Renderer>();
            targetShadows = Array.ConvertAll(targetRenderers, part => part.shadowCastingMode);
        }

        /// <summary>Places the camera directly behind the target without any smoothing.</summary>
        public void SnapBehindTarget()
        {
            yaw = target.eulerAngles.y;
            pitch = settings.startPitch;
            pivot = PivotPosition();
            pivotVelocity = Vector3.zero;
            distance = settings.distance;
            distanceVelocity = 0f;
            Place();
        }

        // Runs after the player has moved this frame.
        void LateUpdate()
        {
            Vector2 look = input.ConsumeLook();
            yaw = Mathf.Repeat(yaw + look.x, 360f);
            pitch = Mathf.Clamp(pitch - look.y, settings.minPitch, settings.maxPitch);
            if (Time.deltaTime > 0f)
            {
                pivot = Vector3.SmoothDamp(pivot, PivotPosition(), ref pivotVelocity, settings.followSmoothTime);
            }

            Place();
        }

        Vector3 PivotPosition() => target.position + Vector3.up * settings.pivotHeight;

        void Place()
        {
            Quaternion rotation = Quaternion.Euler(pitch, yaw, 0f);
            Vector3 arm = rotation * new Vector3(settings.shoulderOffset, 0f, -settings.distance);
            float fullLength = arm.magnitude;
            Vector3 direction = arm / fullLength;

            float clear = fullLength;
            if (Physics.SphereCast(pivot, settings.collisionRadius, direction, out RaycastHit hit, fullLength, obstacles, QueryTriggerInteraction.Ignore))
            {
                clear = Mathf.Max(hit.distance, settings.minDistance);
            }

            // Move in at once so a wall is never crossed; ease back out so the view does not jump.
            if (clear <= distance)
            {
                distance = clear;
                distanceVelocity = 0f;
            }
            else if (Time.deltaTime > 0f)
            {
                distance = Mathf.SmoothDamp(distance, clear, ref distanceVelocity, settings.returnSmoothTime);
            }

            transform.SetPositionAndRotation(pivot + direction * distance, rotation);
            HideTarget(distance < settings.hideDistance);
        }

        /// <summary>Hidden, the character still casts a shadow.</summary>
        void HideTarget(bool hide)
        {
            if (hide == targetHidden) return;

            targetHidden = hide;
            for (int i = 0; i < targetRenderers.Length; i++) targetRenderers[i].shadowCastingMode = hide ? ShadowCastingMode.ShadowsOnly : targetShadows[i];
        }
    }
}
