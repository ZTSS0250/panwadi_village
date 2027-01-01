using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    /// <summary>Somebody who can be seen on a vehicle.</summary>
    public readonly struct Rider
    {
        /// <summary>Names for the PeopleManager: who it is, and how he sits.</summary>
        public readonly string Figure, Posture;
        /// <summary>How far he sits from the place for which the posture was made. Metres to the right, up and to the front.</summary>
        public readonly Vector3 Shift;

        public Rider(string figure, string posture, Vector3 shift = default)
        {
            Figure = figure;
            Posture = posture;
            Shift = shift;
        }
    }

    /// <summary>Who sits on the vehicles that are open enough to see it. Keep in step with Crews in src/vehicles.js of the phone preview, where x points to the left.</summary>
    public static class VehicleCrews
    {
        // Behind the driver of a scooter. The posture was made for a motorcycle.
        static readonly Vector3 OnScooter = new Vector3(0.03f, -0.04f, 0.13f);

        // By the name of the model.
        static readonly Dictionary<string, Rider[][]> Crews = new Dictionary<string, Rider[][]>
        {
            ["motorcycle"] = new[]
            {
                new[] { new Rider("man_shirt", "motorcycle") },
                new[] { new Rider("man_young", "motorcycle") },
                new[] { new Rider("man_jacket", "motorcycle") },
                new[] { new Rider("man_turban", "motorcycle") },
                new[] { new Rider("man_old", "motorcycle") },
                new[] { new Rider("man_shirt", "motorcycle"), new Rider("woman_sari", "sideways") },
                new[] { new Rider("man_jacket", "motorcycle"), new Rider("woman_suit", "sideways") },
                new[] { new Rider("man_young", "motorcycle"), new Rider("man_turban", "behind") },
                new[] { new Rider("man_shirt", "motorcycle"), new Rider("man_young", "behind") }
            },
            ["scooter"] = new[]
            {
                new[] { new Rider("man_shirt", "scooter") },
                new[] { new Rider("man_old", "scooter") },
                new[] { new Rider("man_young", "scooter") },
                new[] { new Rider("man_shirt", "scooter"), new Rider("woman_suit", "sideways", OnScooter) },
                new[] { new Rider("man_old", "scooter"), new Rider("woman_sari", "sideways", OnScooter) }
            },
            ["tractor"] = new[]
            {
                new[] { new Rider("man_turban", "tractor") },
                new[] { new Rider("man_shirt", "tractor") },
                new[] { new Rider("man_old", "tractor") }
            },
            ["bike"] = new[]
            {
                new[] { new Rider("man_young", "bike") },
                new[] { new Rider("man_jacket", "bike") },
                new[] { new Rider("man_shirt", "bike") },
                new[] { new Rider("man_young", "bike"), new Rider("man_shirt", "bikebehind") },
                new[] { new Rider("man_jacket", "bike"), new Rider("woman_suit", "bikesideways") },
                new[] { new Rider("man_shirt", "bike"), new Rider("woman_sari", "bikesideways") }
            },
            ["rickshaw"] = InAuto("passengerlow"),
            ["autolpg"] = InAuto("passenger")
        };

        /// <summary>All crews that this model can have. Null if nobody can be seen in it.</summary>
        public static Rider[][] Of(string model) => Crews.TryGetValue(model, out Rider[][] crews) ? crews : null;

        /// <param name="posture">Of the passengers, whose seat is not equally high in all auto rickshaws.</param>
        static Rider[][] InAuto(string posture)
        {
            Vector3 left = Vector3.left * 0.25f, right = Vector3.right * 0.25f;
            return new[]
            {
                new[] { new Rider("man_shirt", "auto") },
                new[] { new Rider("man_young", "auto"), new Rider("woman_sari", posture, left) },
                new[] { new Rider("man_shirt", "auto"), new Rider("man_turban", posture, right), new Rider("woman_suit", posture, left) },
                new[] { new Rider("man_old", "auto"), new Rider("man_turban", posture) },
                new[] { new Rider("man_young", "auto"), new Rider("woman_suit", posture, right), new Rider("man_old", posture, left) }
            };
        }
    }
}
