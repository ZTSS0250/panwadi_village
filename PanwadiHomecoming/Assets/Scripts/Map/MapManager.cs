using System;
using UnityEngine;

namespace Panwadi
{
    /// <summary>Gives the scene access to the real-world map: coordinates, landmarks and the arrival point.</summary>
    public sealed class MapManager : MonoBehaviour
    {
        public const string BusStopId = "bus_stop";

        // Between the shelter and the road, with room behind for the camera.
        const float ArrivalDistance = 3.5f;

        [SerializeField] MapDefinition definition;

        public MapDefinition Definition => definition;

        /// <summary>Where the player starts exploring: in front of the bus stop, facing it, as if just out of the car.</summary>
        public void GetArrivalPoint(out Vector3 position, out float headingDegrees)
        {
            if (!definition.TryGetLandmark(BusStopId, out MapLandmark stop))
            {
                throw new InvalidOperationException($"The map has no \"{BusStopId}\" landmark. Add it to Tools/map/village.json and rebuild the map.");
            }

            Vector3 towardsRoad = Quaternion.Euler(0f, stop.headingDegrees, 0f) * Vector3.forward;
            position = new Vector3(stop.position.x, 0f, stop.position.y) + towardsRoad * ArrivalDistance;
            headingDegrees = stop.headingDegrees + 180f;

            Vector3 above = position + Vector3.up * 20f;
            if (Physics.Raycast(above, Vector3.down, out RaycastHit ground, 40f, VehicleManager.AllButVehicles, QueryTriggerInteraction.Ignore))
            {
                position = ground.point;
            }
        }
    }
}
