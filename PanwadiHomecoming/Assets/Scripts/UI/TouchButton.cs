using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace Panwadi
{
    /// <summary>On-screen action button that reacts the moment it is touched, not on release.</summary>
    public sealed class TouchButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler
    {
        [SerializeField] Graphic background;
        [SerializeField] Color idleColor = new Color(0f, 0f, 0f, 0.35f);
        [SerializeField] Color activeColor = new Color(0.95f, 0.62f, 0.2f, 0.85f);

        bool held;
        bool highlighted;

        public event Action Pressed;

        /// <summary>Keeps the button lit while its action is switched on.</summary>
        public bool Highlighted
        {
            set
            {
                if (highlighted == value) return;
                highlighted = value;
                Refresh();
            }
        }

        void OnEnable() => Refresh();

        void OnDisable() => held = false;

        public void OnPointerDown(PointerEventData eventData)
        {
            held = true;
            Refresh();
            Pressed?.Invoke();
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            held = false;
            Refresh();
        }

        void Refresh() => background.color = held || highlighted ? activeColor : idleColor;
    }
}
