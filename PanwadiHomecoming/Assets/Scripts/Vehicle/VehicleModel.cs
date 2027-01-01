using System;
using System.Text;
using System.Text.RegularExpressions;
using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// What the header of a file in Assets/Models/Vehicles says about a vehicle. Field names must match PhonePreview/tools/vehicles.html.
    /// Places are metres from the middle of the vehicle on the road, as they stand in the file: z to the front, y up and x to the left. In Unity x points to the right.
    /// </summary>
    [Serializable]
    public sealed class VehicleModel
    {
        /// <summary>The outline for the traffic, in metres from the rear axle.</summary>
        [Serializable]
        public sealed class Shape
        {
            public float width;
            public float front;
            public float back;
            /// <summary>From the rear axle to the front axle. 0 for a trolley, which has only one.</summary>
            public float axles;
            /// <summary>From the rear axle to the middle of the vehicle.</summary>
            public float middle;
            /// <summary>Tractor: from the rear axle back to the hook for the trolley.</summary>
            public float hitch;
            /// <summary>Trolley: from its axle to the hook of the tractor.</summary>
            public float pull;
        }

        /// <summary>The body, a kind of wheel, or something that not every vehicle of this model has.</summary>
        [Serializable]
        public sealed class Part
        {
            public string name;
            /// <summary>Wheels only: the radius, and the middle of each wheel that looks like this.</summary>
            public float radius;
            public Vector3[] places;
            /// <summary>The full shape, and a simple one for the distance.</summary>
            public Level[] levels;
        }

        [Serializable]
        public sealed class Level
        {
            public int vertices;
            public int indices;
        }

        // JsonUtility reads no lists inside lists, so every [x,y,z] has to become an object.
        static readonly Regex Triple = new Regex(@"\[(-?[\d.eE+-]+),(-?[\d.eE+-]+),(-?[\d.eE+-]+)\]");

        /// <summary>Name of the file and of its picture.</summary>
        public string kind;
        /// <summary>What it is in the traffic plan: a "jeep" drives as an "suv".</summary>
        public string @as;
        /// <summary>How often it is chosen, compared with the other models of the same sort.</summary>
        public float share;
        /// <summary>Paints, written like #ffd9a0.</summary>
        public string[] colours;
        /// <summary>Width, height and length.</summary>
        public Vector3 size;
        public Shape shape;
        public Part[] parts;
        /// <summary>Places of the headlights and of the tail lights.</summary>
        public Vector3[] lamps;
        public Vector3[] tails;

        /// <summary>Motorcycles and scooters lean into a bend.</summary>
        public bool IsTwoWheeler => shape.width < 1f;

        /// <summary>Reads the header. The numbers of the parts begin at "end".</summary>
        public static VehicleModel Read(byte[] file, out int end)
        {
            int length = BitConverter.ToInt32(file, 0);
            end = sizeof(int) + length;
            string header = Encoding.UTF8.GetString(file, sizeof(int), length);
            var model = JsonUtility.FromJson<VehicleModel>(Triple.Replace(header, "{\"x\":$1,\"y\":$2,\"z\":$3}"));

            // The file leaves out what a model does not have.
            model.lamps ??= Array.Empty<Vector3>();
            model.tails ??= Array.Empty<Vector3>();
            foreach (Part part in model.parts) part.places ??= Array.Empty<Vector3>();
            return model;
        }
    }
}
