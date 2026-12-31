using UnityEngine;

namespace Panwadi
{
    /// <summary>Tells the animator how fast the player really moves, so the steps match the ground.</summary>
    public sealed class PlayerAnimationController : MonoBehaviour
    {
        public const string SpeedParameter = "Speed";
        public const string StepRateParameter = "StepRate";

        const float SlowestStepRate = 0.4f;

        static readonly int SpeedId = Animator.StringToHash(SpeedParameter);
        static readonly int StepRateId = Animator.StringToHash(StepRateParameter);

        [SerializeField] PlayerController player;
        [SerializeField] PlayerMovementSettings settings;
        [SerializeField] Animator animator;
        [Tooltip("Seconds used to smooth changes between walking and running.")]
        [SerializeField, Range(0f, 0.5f)] float blendTime = 0.12f;

        void Update()
        {
            animator.SetFloat(SpeedId, player.Speed, blendTime, Time.deltaTime);
            // The clips are set up for full walking speed and faster. With the stick pushed halfway the steps slow down too.
            animator.SetFloat(StepRateId, Mathf.Clamp(animator.GetFloat(SpeedId) / settings.walkSpeed, SlowestStepRate, 1f));
        }
    }
}
