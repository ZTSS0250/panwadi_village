using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// Makes a step sound whenever one of the player's shoes touches the ground. Belongs on the player.
    /// Keep in step with src/footShadows.js of the phone preview.
    /// </summary>
    public sealed class Footsteps : MonoBehaviour
    {
        // Metres. A shoe that comes down on its heel from this height makes a step. In between the toes nearly touch the ground too, that is none.
        const float Lifted = 0.02f;
        // Only a jump lifts it so high.
        const float Jumped = 0.25f;
        // Heights of the two bones above the sole of a standing shoe.
        const float Ankle = 0.1f, Toes = 0.04f;
        // Ground is looked for from so far above his feet to so far below. Over anything deeper he is in the air.
        const float StepHeight = 0.35f, Below = 1f;

        [SerializeField] PlayerController player;
        [SerializeField] AudioManager sounds;
        [Header("Bones of the model")]
        [SerializeField] Transform leftAnkle;
        [SerializeField] Transform leftToes;
        [SerializeField] Transform rightAnkle;
        [SerializeField] Transform rightToes;

        // Whether the next touch of the ground is a step.
        bool isLeftComing;
        bool isRightComing;

        // After the Animator has moved the legs.
        void LateUpdate()
        {
            Watch(leftAnkle.position, leftToes.position, ref isLeftComing);
            Watch(rightAnkle.position, rightToes.position, ref isRightComing);
        }

        void Watch(Vector3 ankle, Vector3 toes, ref bool isComing)
        {
            Vector3 above = (ankle + toes) / 2f;
            above.y = player.transform.position.y + StepHeight;
            bool isGround = Physics.Raycast(above, Vector3.down, out RaycastHit hit, StepHeight + Below, VehicleManager.AllButVehicles, QueryTriggerInteraction.Ignore);
            float ground = isGround ? hit.point.y : above.y - StepHeight - Below;
            float heel = ankle.y - Ankle - ground, front = toes.y - Toes - ground, lift = Mathf.Min(heel, front);
            if (lift > Jumped || lift > Lifted && heel <= front) isComing = true;
            else if (isComing && lift < 0f)
            {
                isComing = false;
                sounds.Step(player.Speed);
            }
        }
    }
}
