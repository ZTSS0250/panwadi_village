using UnityEngine;

namespace Panwadi
{
    /// <summary>Hangs the travel bag from the hand: it follows the grip but stays upright, like a real held bag.</summary>
    public sealed class CarriedBag : MonoBehaviour
    {
        [SerializeField] Transform grip;
        [SerializeField] Transform carrier;
        [Tooltip("Offset from the grip in the carrier's own directions, to keep the bag clear of the leg.")]
        [SerializeField] Vector3 offset = new Vector3(0.05f, 0f, 0f);

        // After the Animator has posed the hand for this frame.
        void LateUpdate()
        {
            Quaternion upright = Quaternion.Euler(0f, carrier.eulerAngles.y, 0f);
            transform.SetPositionAndRotation(grip.position + upright * offset, upright);
        }
    }
}
