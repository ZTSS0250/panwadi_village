using UnityEngine;

namespace Panwadi
{
    /// <summary>
    /// Makes everything twice as loud and holds loud moments down. So birds are heard on a phone, and trucks in a thunderstorm are not cut off.
    /// It stands beside the AudioListener, where all sounds come together. Keep in step with the limiter in src/sounds.js of the phone preview.
    /// </summary>
    [RequireComponent(typeof(AudioListener))]
    public sealed class Limiter : MonoBehaviour
    {
        // -14 and -4 decibels. What is softer than the first stays as it is. Above the second, 8 decibels more become 1, and in between the one goes over into the other.
        const float Threshold = 0.1995f, KneeEnd = 0.631f, Bend = 6.18f, Ratio = 8f;
        // Browsers raise the loudness by so much behind their limiter, without being told.
        const float MakeUp = 1.81f;
        // Seconds.
        const float Attack = 0.004f, Release = 0.2f;
        // Seconds. So long it keeps to a loud moment, because the short peaks of rain would be over before it has given way.
        const float Hold = 0.008f;

        float gain = 1f, held = 1f, attack, hold, release;

        void Awake()
        {
            attack = ShareIn(Attack);
            hold = ShareIn(Hold);
            release = ShareIn(Release);
        }

        // Unity calls it on a thread of its own. Both ears follow the louder one, so that nothing moves to the side.
        void OnAudioFilterRead(float[] data, int channels)
        {
            for (int i = 0; i < data.Length; i += channels)
            {
                float loudest = 0f;
                for (int k = i; k < i + channels; k++) loudest = Mathf.Max(loudest, Mathf.Abs(data[k]) / AudioManager.Headroom);
                float wanted = loudest > Threshold ? Curve(loudest) / loudest : 1f;
                held += (wanted - held) * (wanted < held ? 1f : hold);
                gain += (held - gain) * (held < gain ? attack : release);
                for (int k = i; k < i + channels; k++) data[k] *= gain * MakeUp / AudioManager.Headroom;
            }
        }

        static float Curve(float loud)
        {
            float bent = Threshold + (1f - Mathf.Exp(-Bend * (Mathf.Min(loud, KneeEnd) - Threshold))) / Bend;
            return loud < KneeEnd ? bent : bent * Mathf.Pow(loud / KneeEnd, 1f / Ratio);
        }

        /// <summary>Of the way to a new value, in one sample.</summary>
        static float ShareIn(float seconds) => 1f - Mathf.Exp(-1f / (seconds * AudioSettings.outputSampleRate));
    }
}
