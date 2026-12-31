using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Controls;

namespace Panwadi
{
    /// <summary>
    /// The only source of player input. Combines the on-screen controls with keyboard, mouse and gamepad,
    /// so the game can be tested on a PC. Everything reads as zero unless the player is exploring.
    /// </summary>
    [DefaultExecutionOrder(-100)]
    public sealed class MobileInputManager : MonoBehaviour
    {
        public const float MinSensitivity = 0.3f;
        public const float MaxSensitivity = 2.5f;

        const string SensitivityKey = "look_sensitivity";
        // Dragging across the full screen height turns the camera this far, on every screen size.
        const float DegreesPerScreenHeight = 180f;
        const float GamepadDegreesPerSecond = 140f;

        [SerializeField] VirtualJoystick joystick;
        [SerializeField] TouchLookArea lookArea;
        [SerializeField] TouchButton runButton;
        [SerializeField] TouchButton jumpButton;

        float sensitivity = 1f;
        bool runSwitchedOn;
        bool jumpRequested;
        bool wasMoving;

        /// <summary>Movement on the ground plane, length 0 to 1. Y is forwards.</summary>
        public Vector2 Move { get; private set; }

        public bool Run { get; private set; }

        public float Sensitivity
        {
            get => sensitivity;
            set
            {
                sensitivity = Mathf.Clamp(value, MinSensitivity, MaxSensitivity);
                PlayerPrefs.SetFloat(SensitivityKey, sensitivity);
            }
        }

        static bool Exploring => GameManager.Instance.State == GameState.Exploring;

        void Awake() => sensitivity = Mathf.Clamp(PlayerPrefs.GetFloat(SensitivityKey, 1f), MinSensitivity, MaxSensitivity);

        void OnEnable()
        {
            runButton.Pressed += ToggleRun;
            jumpButton.Pressed += RequestJump;
        }

        void OnDisable()
        {
            runButton.Pressed -= ToggleRun;
            jumpButton.Pressed -= RequestJump;
        }

        void Update()
        {
            if (!Exploring)
            {
                Move = Vector2.zero;
                Run = false;
                jumpRequested = false;
                return;
            }

            Keyboard keyboard = Keyboard.current;
            Gamepad gamepad = Gamepad.current;

            Vector2 move = joystick.Value;
            if (keyboard != null)
            {
                move += new Vector2(Axis(keyboard.aKey, keyboard.dKey), Axis(keyboard.sKey, keyboard.wKey));
                if (keyboard.spaceKey.wasPressedThisFrame) RequestJump();
            }

            if (gamepad != null)
            {
                move += gamepad.leftStick.ReadValue();
                if (gamepad.buttonSouth.wasPressedThisFrame) RequestJump();
            }

            Move = Vector2.ClampMagnitude(move, 1f);

            // Run is a switch, so the right thumb stays free for the camera. Letting go of the stick switches it off, sliding across its middle does not.
            bool moving = joystick.IsHeld || Move != Vector2.zero;
            if (wasMoving && !moving) runSwitchedOn = false;
            wasMoving = moving;

            Run = runSwitchedOn
                || (keyboard != null && keyboard.leftShiftKey.isPressed)
                || (gamepad != null && gamepad.rightTrigger.isPressed);
            runButton.Highlighted = runSwitchedOn;
        }

        /// <summary>Camera rotation since the last call, in degrees. X turns right, Y looks up.</summary>
        public Vector2 ConsumeLook()
        {
            Vector2 pixels = lookArea.ConsumeDrag();
            if (!Exploring) return Vector2.zero;

            Mouse mouse = Mouse.current;
            if (mouse != null && mouse.rightButton.isPressed) pixels += mouse.delta.ReadValue();

            Vector2 degrees = pixels * (DegreesPerScreenHeight / Screen.height);
            Gamepad gamepad = Gamepad.current;
            if (gamepad != null) degrees += gamepad.rightStick.ReadValue() * (GamepadDegreesPerSecond * Time.deltaTime);
            return degrees * sensitivity;
        }

        /// <summary>True once for each jump press.</summary>
        public bool ConsumeJump()
        {
            bool requested = jumpRequested;
            jumpRequested = false;
            return requested;
        }

        void ToggleRun() => runSwitchedOn = !runSwitchedOn;

        void RequestJump() => jumpRequested = true;

        static float Axis(ButtonControl negative, ButtonControl positive) =>
            (positive.isPressed ? 1f : 0f) - (negative.isPressed ? 1f : 0f);
    }
}
