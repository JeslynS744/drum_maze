# Drum Maze

A browser-based 2D rhythm maze game where players listen to synthesized directional drum cues and navigate through mazes using matching keyboard or touch inputs.

## 1. Game Description

In **Drum Maze**, movement is driven by rhythm and listening rather than free-roaming alone. On every turn, the game synthesizes a distinct drum pattern corresponding to a cardinal direction (**UP**, **DOWN**, **LEFT**, or **RIGHT**). Listen to the cue, press the matching directional key (or use the optional on-screen Touch Pad), avoid maze walls and moving patrol blockers, and reach the glowing exit beacon.

- Zero external audio or image dependencies — all percussion cues and sound effects are synthesized in real time with the Web Audio API, and all sprites and maze visuals are drawn on an HTML5 Canvas with custom SVG UI icons.
- Completely client-side static web application with progression and audio preferences saved in `localStorage`.

## 2. Technologies Used

- **HTML5 & Canvas 2D**: Semantic multi-screen UI (`Home`, `Select Level`, `How to Play`, `Settings`, and `Game`) plus responsive high-DPI Canvas maze rendering.
- **CSS3**: Responsive desktop and mobile layout (`max-width: 640px`), CSS custom properties, smooth screen transitions, and arcade button/overlay animations.
- **Vanilla JavaScript (ES Modules)**: Clean modular architecture across game state, maze/obstacle simulation, input controls, audio synthesis, progression storage, screen navigation, and UI rendering.
- **Web Audio API**: Real-time drum synthesis (`cueGain` and `sfxGain` buses routed through `masterGain`), autoplay unlock on user interaction, and interactive cue previews.
- **Browser `localStorage`**: Persists level unlocks/completions (`drumMaze.progression.v1`) and audio settings (`drumMaze.settings.v1`).

## 3. Project Structure

```text
drum-maze/
├── index.html          # Root single-page HTML document and screen/overlay markup
├── index.html          # Root single-page HTML document and screen/overlay markup
├── package.json        # Native Node test script definition (zero runtime dependencies)
├── vercel.json         # Static site configuration for Vercel deployment
├── README.md           # Project documentation
├── css/
│   └── style.css       # Arcade theme palette, HUD, overlays, and responsive rules
├── js/
│   ├── main.js         # Application bootstrap wiring audio, game, controls, nav, and UI
│   ├── audio.js        # Web Audio API synthesizer for directional cues and SFX
│   ├── constants.js    # Shared directional coordinates, arrows, and valid inputs
│   ├── controls.js     # Keyboard (Arrows / WASD) and Touch Pad input handler
│   ├── game.js         # Core loop, cue synchronization, collisions, 3-life survival, timer
│   ├── levels.js       # Level definitions (Training / Challenge) and localStorage progression
│   ├── maze.js         # 2D maze grid layouts, BFS pathfinding, and moving ObstacleSystem
│   ├── navigation.js   # Screen state manager with animated transitions
│   ├── player.js       # Grid-based player movement interpolation and wall bump state
│   ├── storage.js      # Safe localStorage JSON read/write helpers
│   └── ui.js           # DOM bindings, HUD updates, and Canvas 2D sprite/maze renderer
└── tests/
    └── core.test.js    # Core Node tests for BFS pathfinding, movement, blockers, and lives
```

## 4. How to Run Locally

Because the application uses native ES modules (`<script type="module">`), serve the `drum-maze` directory over a local HTTP server rather than opening `index.html` directly via `file://`.

Using **Node.js / npx**:

```bash
cd drum-maze
npx serve .
```

*(On Windows PowerShell with restricted script policy, run `npx.cmd serve .`.)*

Run the lightweight core logic tests (`Node.js` built-in test runner, zero dependencies):

```bash
cd drum-maze
node --test tests/core.test.js
```

Using **Python 3**:

```bash
cd drum-maze
python -m http.server 8080
```

Using **VS Code**:
Open `drum-maze/` and click **Go Live** with the Live Server extension.

Then open the local URL printed by your server (for example `http://localhost:8080` or `http://localhost:3000`) in any modern desktop or mobile browser.

## 5. How to Play

1. Click **PLAY** on the Home screen and select an unlocked level.
2. Listen to the directional drum cue (the cue card displays `Listen carefully...` briefly while the pattern plays):
   - **UP (`↑`)**: 1 Low Bass Hit
   - **DOWN (`↓`)**: 1 Sharp Snare
   - **LEFT (`←`)**: 2 Quick Low Hits
   - **RIGHT (`→`)**: 2 Quick Sharp Hits
3. Once prompted (`Your turn — press matching key`), press the matching direction key or tap the Touch Pad direction.
   - Use **Replay Cue** at any time during your turn to hear the current drum pattern again.
   - Use **Settings** or **How to Play** to preview each cue sound and adjust Cue/SFX volume independently.
4. Correct inputs advance your character one cell (`+100` points). Reach the glowing star exit to complete the level (`+500` base completion bonus plus remaining-time bonus in Level 2).

## 6. Level Descriptions

| Level | Mode | Details |
| --- | --- | --- |
| **Level 1 – Rhythm Training** | Training (`100 BPM`, Easy) | Unlocked from the start. Features an `11 × 9` maze with no countdown timer, no moving blockers, and visible directional control hints to help you learn each drum cue at your own pace. Completing Level 1 unlocks Level 2. |
| **Level 2 – Rhythm Challenge** | Challenge (`130 BPM`, Challenge) | Unlocked after completing Level 1. Features a larger `13 × 11` maze, 3 moving patrol blockers along intersecting lanes, a **75-second countdown timer**, faster cue pacing, and **hidden WASD/arrow control hints**. You start with **3 lives**: hitting a wall or colliding with a blocker deducts 1 life and respawns you at your last safe off-lane tile; losing all 3 lives or running out of time triggers Game Over. You can optionally toggle **Touch Pad** on mobile devices. |

## 7. Keyboard Controls

| Action | Keys |
| --- | --- |
| Move Up | `↑` (`ArrowUp`) or `W` |
| Move Down | `↓` (`ArrowDown`) or `S` |
| Move Left | `←` (`ArrowLeft`) or `A` |
| Move Right | `→` (`ArrowRight`) or `D` |
| Beat / How-To-Play Preview | `Space` |

Mobile and touch users can also use the on-screen **Touch Pad** directional buttons (`Touch Pad` toggle inside the bottom cue bar).

## 8. Deployment Instructions (Vercel)

Drum Maze requires **no build step, backend, or database** and deploys directly as a static website.

### Option A: Vercel CLI

1. Install the Vercel CLI if you do not have it:
   ```bash
   npm install -g vercel
   ```
2. Deploy directly from inside the `drum-maze` directory:
   ```bash
   cd drum-maze
   vercel --prod
   ```
   When prompted, accept the defaults (`vercel.json` sets `"framework": null`, `"buildCommand": ""`, and `"outputDirectory": "."`).

### Option B: Vercel Dashboard (Git Integration)

1. Push the repository to GitHub, GitLab, or Bitbucket.
2. In the Vercel Dashboard, click **Add New → Project** and import your repository.
3. If `drum-maze/` is a subfolder of the repository, set **Root Directory** to `drum-maze`.
4. Leave **Framework Preset** as **Other**, **Build Command** empty, and **Output Directory** as `.` (preconfigured by `vercel.json`).
5. Click **Deploy** — Vercel will serve `index.html` and all relative CSS/JS assets directly at your production URL.
