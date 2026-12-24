# Tagfield

AR laser tag for phone browsers. Point your camera at a friend, line up the crosshair, and tag them out. No app to install, no blood.

## Play

The camera needs an `https` address (or `localhost`).

- **On a computer:** `npm start`, then open http://localhost:5173. Needs Node 18 or newer.
- **On a phone:** open https://miguelsharky214-tech.github.io/tagfield/ in Safari or Chrome. GitHub Pages serves it from `main`, with no build step, so every push updates it.

Rounds are always landscape. Hold the phone sideways, even with rotation lock on; if the picture is upside down, pause and tap **Flip the screen**. For full screen on iPhone, use Share, then **Add to Home Screen**. Aim at a person who has agreed to play.

| Control | Touch | Keyboard |
| --- | --- | --- |
| Fire | Fire (hold with the carbine) | Space |
| Aim down sight | Aim | F |
| Reload | Circular arrow | R |
| Swap blaster | Two arrows | Q |
| Scan for people | Radar | E |

Everyone has a 100-point shield. Head tags do 1.7× damage and arms or legs 0.65×. At zero they are tagged out for 3 seconds.

## How it works

| File | Job |
| --- | --- |
| `src/detector.js`, `src/detector.worker.js`, `src/model.js` | Run MoveNet on the camera image in a background thread, on the phone. No video is uploaded |
| `src/tracks.js` | Gives each person a stable id between frames |
| `src/hit.js` | Decides whether the crosshair is on a head, body or limb |
| `src/match.js` | Rules, ammo, shields and score, with no screen or camera code |
| `src/blaster.js`, `src/fx.js`, `src/audio.js` | 3D blasters, effects and synthesised sound |
| `src/main.js` | Screens, controls and the frame loop |

Run the tests with `npm test`. Run `npm run bump` before pushing, so phones never mix cached old files with new ones.

## Limits today

- Solo only: your phone keeps the score, and the person you tag sees nothing.
- Ids are guesses from position. Someone who leaves view for more than 1.5 seconds comes back with a full shield.
- Low light, heavy zoom and very distant people make detection weaker.
- The detector also accepts people on posters and TV screens.

## Plan for multiplayer (2 to 4 friends, room code)

1. **Room server.** A small WebSocket server holds each room: players, shields, clock. `match.js` moves there almost unchanged, so phones can't invent their own score.
2. **Join.** One player creates a room and shares a 4-letter code. Phones send "I fired and hit target X, zone Y"; the server checks it and tells the tagged phone, which flashes, buzzes and locks its blaster for 3 seconds.
3. **Who did I hit?** The camera sees *a person*, not *which player*. With two players it can only be the other one. For three or four, each player gets a team-coloured band or shirt, and the game compares the colour on the detected torso with the players in the room.
4. **Fairness.** The server checks fire rate, ammo and whether the shooter was already out.

Start with step 1 and 2 for two players, then add colours.

## Third-party parts

- `model/`: MoveNet MultiPose Lightning by Google (Apache 2.0), as converted in [@vladmandic/human-models](https://www.npmjs.com/package/@vladmandic/human-models) 3.0.4 (MIT). Weights are repackaged as base64 JSON, values unchanged
- `vendor/tf.min.js`: TensorFlow.js 4.22.0 (Apache 2.0)
- `vendor/three.min.js`: three.js 0.188.0 (MIT)
- `fonts/`: Barlow Condensed (SIL Open Font License 1.1)
