using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    [Serializable]
    public sealed class MapLandmark
    {
        public string id;
        public string label;
        [Tooltip("Metres east (x) and north (y) of the map origin.")]
        public Vector2 position;
        [Tooltip("Compass direction the landmark faces: 0 is north, 90 is east.")]
        public float headingDegrees;
        [Tooltip("The real place can be so many metres away. 0 if nobody knows.")]
        public float accuracy;
        [Tooltip("Off means the position is a guess that nobody from the village has confirmed.")]
        public bool verified;
        public string note;
    }

    /// <summary>
    /// Links the game world to the real one. World X is metres east and world Z is metres north of the origin.
    /// Created by "Panwadi > Rebuild Map From Data"; change Tools/map/village.json instead of this asset.
    /// </summary>
    public sealed class MapDefinition : ScriptableObject
    {
        const int GridSquares = 16;
        const string GoogleMaps = "https://www.google.com/maps/@?api=1&map_action=";

        public string villageName;
        public double originLatitude;
        public double originLongitude;
        [Tooltip("Playable area in metres: x is east, y is north.")]
        public Rect bounds;
        public string attribution;
        public List<MapLandmark> landmarks = new List<MapLandmark>();

        // Series for the WGS84 ellipsoid. Tools/map/build-map.mjs uses the same formula.
        double MetresPerDegreeLatitude
        {
            get
            {
                double phi = originLatitude * Math.PI / 180.0;
                return 111132.92 - 559.82 * Math.Cos(2.0 * phi) + 1.175 * Math.Cos(4.0 * phi);
            }
        }

        double MetresPerDegreeLongitude
        {
            get
            {
                double phi = originLatitude * Math.PI / 180.0;
                return 111412.84 * Math.Cos(phi) - 93.5 * Math.Cos(3.0 * phi) + 0.118 * Math.Cos(5.0 * phi);
            }
        }

        public Vector3 ToWorld(double latitude, double longitude) => new Vector3(
            (float)((longitude - originLongitude) * MetresPerDegreeLongitude),
            0f,
            (float)((latitude - originLatitude) * MetresPerDegreeLatitude));

        public void ToGeographic(Vector3 world, out double latitude, out double longitude)
        {
            latitude = originLatitude + world.z / MetresPerDegreeLatitude;
            longitude = originLongitude + world.x / MetresPerDegreeLongitude;
        }

        /// <summary>Square on the printed plan (Documentation/panwadi_map.svg), for example "F8".</summary>
        public string GridSquare(Vector3 world)
        {
            int column = Mathf.Clamp((int)((world.x - bounds.xMin) / bounds.width * GridSquares), 0, GridSquares - 1);
            int row = Mathf.Clamp((int)((bounds.yMax - world.z) / bounds.height * GridSquares), 0, GridSquares - 1);
            return $"{(char)('A' + column)}{row + 1}";
        }

        /// <summary>Position text for the pause menu, used to report where real places are.</summary>
        public string Describe(Vector3 world)
        {
            ToGeographic(world, out double latitude, out double longitude);
            return FormattableString.Invariant($"You are at {latitude:F6}, {longitude:F6} (map square {GridSquare(world)})");
        }

        /// <summary>
        /// Opens the nearest Google Street View picture, looking the given way. Google does not allow its pictures
        /// inside a game, but anybody may link to them, without a key.
        /// </summary>
        public string StreetViewLink(Vector3 world, float headingDegrees)
        {
            ToGeographic(world, out double latitude, out double longitude);
            return FormattableString.Invariant($"{GoogleMaps}pano&viewpoint={latitude:F6}%2C{longitude:F6}&heading={(int)Mathf.Repeat(headingDegrees, 360f)}");
        }

        /// <summary>Opens the satellite picture of the place where the player stands in Google Maps.</summary>
        public string SatelliteLink(Vector3 world)
        {
            ToGeographic(world, out double latitude, out double longitude);
            return FormattableString.Invariant($"{GoogleMaps}map&center={latitude:F6}%2C{longitude:F6}&zoom=19&basemap=satellite");
        }

        public bool TryGetLandmark(string id, out MapLandmark landmark)
        {
            landmark = landmarks.Find(candidate => candidate.id == id);
            return landmark != null;
        }
    }
}
