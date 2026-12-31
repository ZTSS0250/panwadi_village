using UnityEngine;
using UnityEngine.UI;

namespace Panwadi
{
    public sealed class MainMenuController : MonoBehaviour
    {
        [SerializeField] Button playButton;
        [SerializeField] Button quitButton;
        [SerializeField] MapDefinition map;
        [SerializeField] Text attributionLabel;

        void Start()
        {
            GameManager.Instance.SetState(GameState.MainMenu);
            playButton.onClick.AddListener(Play);
            quitButton.onClick.AddListener(Application.Quit);
            attributionLabel.text = map.attribution;
        }

        void Play()
        {
            playButton.interactable = false;
            // Until the flight, airport and car scenes exist (phase 6), the game starts at the bus stop.
            SceneFlow.Load(SceneFlow.Village);
        }
    }
}
