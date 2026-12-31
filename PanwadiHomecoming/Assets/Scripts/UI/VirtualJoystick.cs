using UnityEngine;
using UnityEngine.EventSystems;

namespace Panwadi
{
    /// <summary>
    /// Movement stick. Sits on a large touch zone; the stick jumps to wherever the thumb lands, so there is no need to look for it.
    /// </summary>
    public sealed class VirtualJoystick : MonoBehaviour, IInitializePotentialDragHandler, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        const int NoFinger = int.MinValue;

        [Tooltip("Round background. Anchor it to the bottom-left corner of this zone with a centred pivot.")]
        [SerializeField] RectTransform background;
        [SerializeField] RectTransform handle;
        [SerializeField, Range(0f, 0.5f)] float deadZone = 0.12f;

        RectTransform zone;
        Vector2 restPosition;
        int finger = NoFinger;

        /// <summary>Stick position, from zero length at rest to 1 at the edge.</summary>
        public Vector2 Value { get; private set; }

        public bool IsHeld => finger != NoFinger;

        float Radius => background.rect.width * 0.5f;

        void Awake()
        {
            zone = (RectTransform)transform;
            restPosition = background.anchoredPosition;
        }

        void OnDisable() => Release();

        public void OnInitializePotentialDrag(PointerEventData eventData) => eventData.useDragThreshold = false;

        public void OnPointerDown(PointerEventData eventData)
        {
            if (finger != NoFinger || !TryGetZonePoint(eventData, out Vector2 point)) return;

            finger = eventData.pointerId;
            Vector2 size = zone.rect.size;
            background.anchoredPosition = new Vector2(
                Mathf.Clamp(point.x, Radius, Mathf.Max(Radius, size.x - Radius)),
                Mathf.Clamp(point.y, Radius, Mathf.Max(Radius, size.y - Radius)));
            MoveHandle(point);
        }

        public void OnDrag(PointerEventData eventData)
        {
            if (eventData.pointerId == finger && TryGetZonePoint(eventData, out Vector2 point)) MoveHandle(point);
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            if (eventData.pointerId == finger) Release();
        }

        /// <summary>Touch position measured from the zone's bottom-left corner.</summary>
        bool TryGetZonePoint(PointerEventData eventData, out Vector2 point)
        {
            bool hit = RectTransformUtility.ScreenPointToLocalPointInRectangle(zone, eventData.position, eventData.pressEventCamera, out point);
            point -= zone.rect.min;
            return hit;
        }

        void MoveHandle(Vector2 point)
        {
            Vector2 offset = Vector2.ClampMagnitude((point - background.anchoredPosition) / Radius, 1f);
            handle.anchoredPosition = offset * Radius;

            float length = offset.magnitude;
            Value = length <= deadZone ? Vector2.zero : offset / length * Mathf.InverseLerp(deadZone, 1f, length);
        }

        void Release()
        {
            finger = NoFinger;
            Value = Vector2.zero;
            handle.anchoredPosition = Vector2.zero;
            if (zone != null) background.anchoredPosition = restPosition;
        }
    }
}
