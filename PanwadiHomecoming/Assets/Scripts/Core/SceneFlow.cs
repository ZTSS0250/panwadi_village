using UnityEngine.SceneManagement;

namespace Panwadi
{
    /// <summary>Scene names and loading, in one place.</summary>
    public static class SceneFlow
    {
        public const string MainMenu = "MainMenu";
        public const string Flight = "FlightScene";
        public const string Airport = "AirportScene";
        public const string CarJourney = "CarJourneyScene";
        public const string Village = "PanwadiVillage";

        public static void Load(string sceneName) => SceneManager.LoadSceneAsync(sceneName);
    }
}
