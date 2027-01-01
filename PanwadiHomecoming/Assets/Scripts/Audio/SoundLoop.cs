using UnityEngine;

namespace Panwadi
{
    /// <summary>A number that flows to another one, so that nobody hears a jump.</summary>
    public struct Glide
    {
        public float Now, Wanted;

        public void Jump(float value) => Now = Wanted = value;

        public void Move(float share) => Now += (Wanted - Now) * share;
    }

    /// <summary>One recording that goes round and round for as long as it can be heard.</summary>
    public sealed class SoundLoop
    {
        readonly AudioSource source;
        Glide loud, rate;

        public SoundLoop(AudioSource source)
        {
            this.source = source;
            source.loop = true;
        }

        public bool IsPlaying => source.isPlaying;

        /// <summary>What it changes to from now on. When that is too soft to be heard, it fades out and ends.</summary>
        /// <param name="rate">How many times faster than recorded.</param>
        public void Set(AudioClip clip, float loud, float rate = 1f)
        {
            this.loud.Wanted = loud < AudioManager.Silent ? 0f : loud;
            if (loud < AudioManager.Silent) return;

            this.rate.Wanted = rate;
            // Unity also ends everything when another loudspeaker or headphones are plugged in.
            if (source.isPlaying) return;

            this.loud.Now = 0f;
            this.rate.Now = rate;
            source.volume = 0f;
            source.pitch = rate;
            source.clip = clip;
            // Anywhere, or two vehicles of the same kind would sound like one.
            source.timeSamples = Random.Range(0, clip.samples);
            source.Play();
        }

        /// <param name="share">Which share of the way to its new loudness it goes in this frame.</param>
        /// <param name="volume">Comes on top of its own loudness.</param>
        public void Move(float share, float volume)
        {
            if (!source.isPlaying) return;

            loud.Move(share);
            rate.Move(share);
            if (loud.Wanted == 0f && loud.Now < AudioManager.Silent)
            {
                source.Stop();
                return;
            }

            source.volume = loud.Now * volume;
            source.pitch = rate.Now;
        }

        public void Stop()
        {
            loud.Jump(0f);
            source.Stop();
        }
    }
}
