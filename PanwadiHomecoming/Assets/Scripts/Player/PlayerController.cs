using UnityEngine;

namespace Panwadi
{
    /// <summary>Walks, runs, turns and jumps the player relative to the camera, using a CharacterController.</summary>
    [RequireComponent(typeof(CharacterController))]
    public sealed class PlayerController : MonoBehaviour
    {
        // Small downward push that keeps the character on the ground when walking down slopes.
        const float GroundStick = -4f;
        const float FallLimit = -30f;

        [SerializeField] PlayerMovementSettings settings;
        [SerializeField] MobileInputManager input;
        [SerializeField] Transform cameraTransform;

        CharacterController body;
        Vector3 planarVelocity;
        float verticalVelocity;
        float turnVelocity;
        float lastGroundedTime = float.NegativeInfinity;
        Vector3 respawnPosition;
        float respawnHeading;
        // Metres that somebody else has moved him since the last frame.
        Vector3 pushed;

        /// <summary>Actual horizontal speed after collisions, so the legs stop when a wall stops the player.</summary>
        public float Speed { get; private set; }

        void Awake()
        {
            body = GetComponent<CharacterController>();
            respawnPosition = transform.position;
            respawnHeading = transform.eulerAngles.y;
        }

        void Update()
        {
            float deltaTime = Time.deltaTime;
            if (deltaTime <= 0f) return;

            Vector3 direction = CameraRelative(input.Move);
            UpdatePlanarVelocity(direction, deltaTime);
            Turn(direction);
            UpdateVerticalVelocity(deltaTime);

            body.Move((planarVelocity + Vector3.up * verticalVelocity) * deltaTime);

            Vector3 actual = body.velocity + pushed / deltaTime;
            actual.y = 0f;
            Speed = actual.magnitude;
            pushed = Vector3.zero;

            if (transform.position.y < FallLimit) Teleport(respawnPosition, respawnHeading);
        }

        /// <summary>Moves the player instantly and makes that place the respawn point.</summary>
        public void Teleport(Vector3 position, float headingDegrees)
        {
            // An enabled CharacterController would overwrite the new position.
            body.enabled = false;
            transform.SetPositionAndRotation(position, Quaternion.Euler(0f, headingDegrees, 0f));
            body.enabled = true;

            planarVelocity = Vector3.zero;
            verticalVelocity = 0f;
            respawnPosition = position;
            respawnHeading = headingDegrees;
        }

        /// <summary>Moves the player out of the way of a vehicle, as far as walls let him. It has to come before his own Update.</summary>
        public void PushAside(Vector3 way)
        {
            Vector3 before = transform.position;
            // Without the push downwards he would count as falling, and could not jump.
            body.Move(way + Vector3.up * (body.isGrounded ? GroundStick * Time.deltaTime : 0f));
            pushed += transform.position - before;
        }

        Vector3 CameraRelative(Vector2 move)
        {
            Quaternion heading = Quaternion.Euler(0f, cameraTransform.eulerAngles.y, 0f);
            return heading * new Vector3(move.x, 0f, move.y);
        }

        void UpdatePlanarVelocity(Vector3 direction, float deltaTime)
        {
            Vector3 target = direction * (input.Run ? settings.runSpeed : settings.walkSpeed);
            bool speedingUp = target.sqrMagnitude > planarVelocity.sqrMagnitude;
            float rate = speedingUp ? settings.acceleration : settings.deceleration;
            planarVelocity = Vector3.MoveTowards(planarVelocity, target, rate * deltaTime);
        }

        void Turn(Vector3 direction)
        {
            if (direction.sqrMagnitude < 0.0001f)
            {
                turnVelocity = 0f;
                return;
            }

            float target = Mathf.Atan2(direction.x, direction.z) * Mathf.Rad2Deg;
            float yaw = Mathf.SmoothDampAngle(transform.eulerAngles.y, target, ref turnVelocity, settings.turnSmoothTime);
            transform.rotation = Quaternion.Euler(0f, yaw, 0f);
        }

        void UpdateVerticalVelocity(float deltaTime)
        {
            if (body.isGrounded)
            {
                lastGroundedTime = Time.time;
                if (verticalVelocity < 0f) verticalVelocity = GroundStick;
            }
            else if (verticalVelocity > 0f && (body.collisionFlags & CollisionFlags.Above) != 0)
            {
                verticalVelocity = 0f;
            }

            bool canJump = Time.time - lastGroundedTime <= settings.groundedGraceTime;
            if (input.ConsumeJump() && canJump)
            {
                verticalVelocity = Mathf.Sqrt(-2f * settings.gravity * settings.jumpHeight);
                lastGroundedTime = float.NegativeInfinity;
            }

            verticalVelocity += settings.gravity * deltaTime;
        }
    }
}
