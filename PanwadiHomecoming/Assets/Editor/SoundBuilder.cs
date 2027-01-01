using System;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Puts everything that is heard into the village scene.</summary>
    static class SoundBuilder
    {
        /// <param name="village">The map, with the places that sounds come from.</param>
        public static AudioManager Create(GameObject village, PlayerController player, Transform cameraTransform, DayCycle day, WeatherController weather, VehicleManager vehicles)
        {
            var sounds = new GameObject("Sounds").AddComponent<AudioManager>();
            sounds.SetUp(SoundAssets.Recordings());
            EditorAssets.SetReferences(sounds, ("settings", EditorAssets.Load<TextAsset>(SoundAssets.SettingsPath)), ("spots", village.GetComponent<SoundSpots>()),
                ("player", player.transform), ("cameraTransform", cameraTransform), ("day", day), ("weather", weather), ("vehicles", vehicles));
            cameraTransform.gameObject.AddComponent<Limiter>();

            // Bones as PlayerPrefabBuilder imports them.
            Transform[] bones = player.GetComponentsInChildren<Transform>(true);
            EditorAssets.SetReferences(player.gameObject.AddComponent<Footsteps>(), ("player", player), ("sounds", sounds),
                ("leftAnkle", Bone("Bip01 L Foot")), ("leftToes", Bone("Bip01 L Toe0")), ("rightAnkle", Bone("Bip01 R Foot")), ("rightToes", Bone("Bip01 R Toe0")));
            return sounds;

            Transform Bone(string name)
            {
                Transform bone = Array.Find(bones, part => part.name == name);
                if (bone == null) throw new InvalidOperationException($"The model of the player has no \"{name}\" bone.");
                return bone;
            }
        }
    }
}
