using System;
using UnityEngine;

namespace Panwadi
{
    /// <summary>Where birds, dogs and bells can be heard from. Part of the map prefab, so every rebuild of the map fills it in again.</summary>
    public sealed class SoundSpots : MonoBehaviour
    {
        [Tooltip("The middle of each one on the map: x is east, y is north.")]
        [SerializeField] Vector2[] trees;
        [SerializeField] Vector2[] houses;
        [Tooltip("Only temples with a bell. A shrine beside the road has none.")]
        [SerializeField] Vector2[] temples;

        /// <summary>Called by the map builder.</summary>
        public void SetUp(Vector2[] trees, Vector2[] houses, Vector2[] temples)
        {
            this.trees = trees;
            this.houses = houses;
            this.temples = temples;
        }

        /// <param name="kind">As in soundscape.json: trees, houses or temples.</param>
        public Vector2[] Of(string kind) => kind switch
        {
            "trees" => trees,
            "houses" => houses,
            "temples" => temples,
            _ => throw new ArgumentException($"No sound can come from \"{kind}\".")
        };
    }
}
