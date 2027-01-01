using System;
using System.Collections.Generic;
using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// Draws the people of the village, so far only those who ride on vehicles.
    /// Whoever wants somebody to be seen calls Add for him in every frame, from Update or LateUpdate, also while the game is paused.
    /// This script comes after all others, draws everybody and forgets them. Keep in step with src/people.js of the phone preview.
    /// </summary>
    [DefaultExecutionOrder(100)]
    public sealed class PeopleManager : MonoBehaviour
    {
        // Metres from the camera up to which a body has all its triangles.
        const float DetailDistance = 17f;

        [Tooltip("The files of all figures that can be seen.")]
        [SerializeField] TextAsset[] figures;
        [Tooltip("The picture of each figure, in the same order.")]
        [SerializeField] Texture2D[] pictures;
        [Tooltip("movements.bytes with the recorded movements that all figures share.")]
        [SerializeField] TextAsset movements;
        [Tooltip("The movements to use from that file, for example m_walk. All of them together would take 10 MB. Riders need none, their postures are in the files of the figures.")]
        [SerializeField] string[] movementNames = { };
        [Tooltip("Uses the shader \"Panwadi/Person\" and has GPU instancing switched on.")]
        [SerializeField] Material material;
        [Tooltip("The camera.")]
        [SerializeField] Transform viewer;

        readonly Dictionary<string, Crowd> crowds = new Dictionary<string, Crowd>();

        /// <summary>Called by the scene builder with the files of the figures, and with their pictures in the same order.</summary>
        public void SetUp(TextAsset[] figures, Texture2D[] pictures)
        {
            this.figures = figures;
            this.pictures = pictures;
        }

        void Awake()
        {
            List<FigureShape> shapes = FigureShapes.Load(figures, movements, movementNames);
            for (int i = 0; i < shapes.Count; i++) crowds.Add(shapes[i].Name, new Crowd(shapes[i], pictures[i]));
        }

        /// <summary>Shows somebody in this frame.</summary>
        /// <param name="figure">Name of the file, for example "man_shirt".</param>
        /// <param name="place">Where he stands and which way he looks. Riders sit as if this were the place of their vehicle.</param>
        /// <param name="movement">What he does, for example "motorcycle".</param>
        /// <param name="seconds">How long he has been doing it.</param>
        /// <param name="firstGarment">Chooses the colour of the first garment. Any number from 0.</param>
        /// <param name="secondGarment">Chooses the colour of the second garment. Any number from 0.</param>
        public void Add(string figure, in Matrix4x4 place, string movement, float seconds, int firstGarment, int secondGarment)
        {
            if (!crowds.TryGetValue(figure, out Crowd crowd)) throw new InvalidOperationException($"The PeopleManager has no figure called \"{figure}\".");

            bool isNear = (place.GetPosition() - viewer.position).sqrMagnitude < DetailDistance * DetailDistance;
            crowd.Add(isNear, place, movement, seconds, firstGarment, secondGarment);
        }

        void LateUpdate()
        {
            foreach (Crowd crowd in crowds.Values) crowd.Draw(material);
        }
    }
}
