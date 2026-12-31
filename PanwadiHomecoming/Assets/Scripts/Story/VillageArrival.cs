using System.Collections;
using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// Opens the village scene: puts the businessman at the bus stop, shows the welcome title and hands over control.
    /// The car arrival in phase 7 will run before this.
    /// </summary>
    public sealed class VillageArrival : MonoBehaviour
    {
        [SerializeField] MapManager map;
        [SerializeField] PlayerController player;
        [SerializeField] ThirdPersonCameraController followCamera;
        [SerializeField] CanvasGroup titleCard;
        [SerializeField, Min(0f)] float titleSeconds = 3f;
        [SerializeField, Min(0.01f)] float fadeSeconds = 1f;

        IEnumerator Start()
        {
            map.GetArrivalPoint(out Vector3 position, out float heading);
            player.Teleport(position, heading);
            followCamera.SnapBehindTarget();
            GameManager.Instance.SetState(GameState.Exploring);

            titleCard.gameObject.SetActive(true);
            titleCard.alpha = 1f;
            yield return new WaitForSeconds(titleSeconds);

            for (float left = fadeSeconds; left > 0f; left -= Time.deltaTime)
            {
                titleCard.alpha = left / fadeSeconds;
                yield return null;
            }

            titleCard.gameObject.SetActive(false);
        }
    }
}
