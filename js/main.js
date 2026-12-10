import { AudioEngine } from "./audio.js";
import { ControlsManager } from "./controls.js";
import { GameEngine } from "./game.js";
import { getLevels } from "./levels.js";
import { NavigationManager } from "./navigation.js";
import { UIManager } from "./ui.js";

/**
 * Bootstrap the Drum Maze application on DOM ready.
 */
function bootstrap() {
  const audio = new AudioEngine();
  audio.bindUnlockOnInteraction();

  const game = new GameEngine({ audio });
  const ui = new UIManager({ game, audio });

  const handleGameAction = (action) => {
    audio.ensureContext();
    game.handleInput(action);
  };

  const handleHowToAction = (action) => {
    ui.previewDirectionCue(action);
  };

  const controls = new ControlsManager({
    onAction: handleGameAction,
  });

  game.onStateChange = (snapshot) => {
    ui.updateHUD(snapshot);
  };

  const navigation = new NavigationManager({
    initialScreen: "home",
    onScreenChange: (nextScreen, prevScreen) => {
      if (prevScreen) {
        audio.ensureContext();
        audio.playHiHat();
      }

      if (prevScreen === "game") {
        controls.detach();
        ui.stopCanvasLoop();
        game.stop();
      } else if (prevScreen === "how-to-play") {
        controls.detach();
      }

      if (nextScreen === "game") {
        controls.setActionHandler(handleGameAction);
        game.start();
        controls.attach(document.getElementById("screen-game") || document);
        ui.startCanvasLoop();
      } else if (nextScreen === "how-to-play") {
        controls.setActionHandler(handleHowToAction);
        controls.attach(document.getElementById("screen-how-to-play") || document);
      } else if (nextScreen === "levels") {
        ui.renderLevels(getLevels());
      }
    },
  });

  ui.init(getLevels(), (levelId) => {
    if (game.selectLevel(levelId)) {
      navigation.navigateTo("game");
    }
  });

  navigation.init();
}

document.addEventListener("DOMContentLoaded", bootstrap);
