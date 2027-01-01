using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace Panwadi.EditorTools
{
    /// <summary>Import settings of the recordings, and which recordings there are of each sound.</summary>
    static class SoundAssets
    {
        public const string SettingsPath = "Assets/Settings/soundscape.json";

        const string Folder = "Assets/Audio";
        // Bytes: one second.
        const long ShortFile = 64000;
        // What fills the air goes round and round, and so do the engines.
        static readonly string[] Atmosphere = { "rain", "insects", "sparrows" };

        /// <summary>
        /// Loops stay as they are: AudioManager makes copies of some, and at the end of a loop nobody may hear a seam.
        /// So do short sounds, which often come together. Long ones are compressed, and unpacked only while they are heard.
        /// </summary>
        public static void ConfigureRecordings()
        {
            string[] loops = Soundscape.Read(EditorAssets.Load<TextAsset>(SettingsPath)).engines.Select(engine => engine.sound).Concat(Atmosphere).ToArray();
            foreach (string path in Paths())
            {
                bool isWhole = loops.Contains(NameOf(path)) || new FileInfo(path).Length < ShortFile;
                var importer = (AudioImporter)AssetImporter.GetAtPath(path);
                AudioImporterSampleSettings settings = importer.defaultSampleSettings;
                settings.loadType = isWhole ? AudioClipLoadType.DecompressOnLoad : AudioClipLoadType.CompressedInMemory;
                settings.compressionFormat = isWhole ? AudioCompressionFormat.PCM : AudioCompressionFormat.Vorbis;
                settings.quality = 0.7f;
                settings.sampleRateSetting = AudioSampleRateSetting.PreserveSampleRate;
                importer.defaultSampleSettings = settings;
                // Copies can only be made of what is there from the start.
                importer.loadInBackground = false;
                importer.SaveAndReimport();
            }
        }

        /// <summary>The files bell_1.wav, bell_2.wav and so on are the recordings of "bell".</summary>
        public static Recording[] Recordings() => Paths()
            .GroupBy(NameOf)
            .Select(cuts => new Recording { name = cuts.Key, cuts = cuts.Select(EditorAssets.Load<AudioClip>).ToArray() })
            .ToArray();

        static string[] Paths() => AssetDatabase.FindAssets("t:AudioClip", new[] { Folder }).Select(AssetDatabase.GUIDToAssetPath).OrderBy(path => path, StringComparer.Ordinal).ToArray();

        static string NameOf(string path)
        {
            string file = Path.GetFileNameWithoutExtension(path);
            int end = file.LastIndexOf('_');
            return end > 0 ? file.Substring(0, end) : file;
        }
    }
}
