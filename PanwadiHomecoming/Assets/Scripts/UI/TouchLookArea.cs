using UnityEngine;
using UnityEngine.EventSystems;

namespace Panwadi
{
    /// <summary>
    /// Invisible area that turns a thumb drag into camera movement.
    /// Every finger on it counts, so a hand resting on the edge of the screen does not block the thumb.
    /// </summary>
    public sealed class TouchLookArea : MonoBehaviour, IInitializePotentialDragHandler, IDragHandler
    {
        Vector2 pending;

        /// <summary>Pixels dragged since the last call.</summary>
        public Vector2 ConsumeDrag()
        {
            Vector2 drag = pending;
            pending = Vector2.zero;
            return drag;
        }

        void OnDisable() => pending = Vector2.zero;

        public void OnInitializePotentialDrag(PointerEventData eventData) => eventData.useDragThreshold = false;

        public void OnDrag(PointerEventData eventData) => pending += eventData.delta;
    }
}
