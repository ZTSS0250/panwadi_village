using UnityEngine;

namespace Panwadi
{
    /// <summary>A vehicle that can be heard: its engine and its tyres.</summary>
    public sealed class EngineVoice
    {
        /// <summary>
        /// The recordings of engines must be copies that are so many times faster than the real ones.
        /// Unity plays nothing faster than three times, and the engine of a small car that comes closer needs more.
        /// </summary>
        public const float HeadStart = 2f;
        /// <summary>Tyres are so many times faster than their recording.</summary>
        public const float TyresRate = 0.9f;

        // Metres per second.
        const float SpeedOfSound = 343f, LoudestTyres = 18f;
        // Nothing comes closer or drives away faster than this. More means that the player has been put somewhere else.
        const float Fastest = 40f;

        readonly AudioSource engineSource, tyresSource;
        readonly AudioLowPassFilter engineAir, tyresAir;
        readonly SoundLoop engine, tyres;
        readonly AudioClip tyresClip;
        Glide loud, side, tone;
        float muffled;
        float away;

        /// <summary>Whom it belongs to. Null while nobody needs it.</summary>
        public Vehicle Vehicle { get; private set; }

        /// <summary>Whether the next vehicle can have it, because the last one has faded out.</summary>
        public bool IsFree => Vehicle == null && !engine.IsPlaying && !tyres.IsPlaying;

        public EngineVoice(AudioSource engineSource, AudioSource tyresSource, AudioClip tyresClip)
        {
            this.engineSource = engineSource;
            this.tyresSource = tyresSource;
            this.tyresClip = tyresClip;
            engine = new SoundLoop(engineSource);
            tyres = new SoundLoop(tyresSource);
            engineAir = engineSource.gameObject.AddComponent<AudioLowPassFilter>();
            tyresAir = tyresSource.gameObject.AddComponent<AudioLowPassFilter>();
        }

        /// <param name="heard">How it sounds from where the player is.</param>
        /// <param name="seconds">Time since the last call.</param>
        public void Follow(Vehicle vehicle, Soundscape.Engine kind, AudioClip engineClip, in Heard heard, float seconds)
        {
            // Higher while it comes closer, lower while it drives away.
            float closing = vehicle == Vehicle ? Mathf.Clamp((away - heard.Away) / seconds, -Fastest, Fastest) : 0f, shift = SpeedOfSound / (SpeedOfSound - closing);
            if (vehicle != Vehicle)
            {
                Vehicle = vehicle;
                muffled = kind.muffled;
                loud.Jump(heard.Loud);
                side.Jump(heard.Side);
                tone.Jump(heard.Tone);
            }

            away = heard.Away;
            loud.Wanted = heard.Loud;
            side.Wanted = heard.Side;
            tone.Wanted = heard.Tone;

            float speed = vehicle.Speed, gear = GearAt(kind.gears, speed), revs = speed / gear, push = Mathf.Clamp01(vehicle.Acceleration / vehicle.Driver.Pull);
            // No two engines sound the same.
            float own = 1f + (vehicle.Colour % 13 - 6) / 100f;
            engine.Set(engineClip, kind.loud * (0.55f + 0.25f * revs + 0.2f * push), Mathf.Lerp(kind.idle, kind.most, revs) * own * shift / HeadStart);
            float rolling = speed / LoudestTyres;
            tyres.Set(tyresClip, kind.tyres * Mathf.Min(1f, rolling * rolling), TyresRate * shift);
        }

        /// <summary>The vehicle has gone, or others are louder.</summary>
        public void Rest()
        {
            Vehicle = null;
            engine.Set(null, 0f);
            tyres.Set(null, 0f);
        }

        /// <param name="share">Which share of the way to its new sound it goes in this frame.</param>
        /// <param name="volume">Loudness of everything together.</param>
        public void Move(float share, float volume)
        {
            if (IsFree) return;

            loud.Move(share);
            side.Move(share);
            tone.Move(share);
            // The sound of the engine passes the bonnet and the air. One filter that stops at the lower of both comes close to two in a row.
            engineAir.cutoffFrequency = Mathf.Min(tone.Now, muffled);
            tyresAir.cutoffFrequency = tone.Now;
            engineSource.panStereo = side.Now;
            tyresSource.panStereo = side.Now;
            engine.Move(share, loud.Now * volume);
            tyres.Move(share, loud.Now * volume);
        }

        public void Stop()
        {
            Vehicle = null;
            engine.Stop();
            tyres.Stop();
        }

        /// <summary>The speed at which the present gear ends. In the last gear the engine cannot run faster than at its end.</summary>
        static float GearAt(float[] gears, float speed)
        {
            foreach (float end in gears)
            {
                if (speed < end) return end;
            }

            return speed;
        }
    }
}
