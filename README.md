# Tagfield

AR laser tag for phone browsers. Point your camera at a friend, line up the crosshair, and tag them out. No app to install, no blood.

## Play

The camera needs an `https` address (or `localhost`).

- **On a computer:** `npm start`, then open http://localhost:5173. Needs Node 18 or newer.
- **On a phone:** open https://miguelsharky214-tech.github.io/tagfield/ in Safari or Chrome. GitHub Pages serves it from `main`, with no build step, so every push updates it.

Rounds are always landscape. Hold the phone sideways, even with rotation lock on; if the picture is upside down, pause and tap **Flip the screen**. If only the camera picture is turned, which happens on some Android tablets, pause and tap **Rotate it**. For full screen on iPhone, use Share, then **Add to Home Screen**. Aim at a person who has agreed to play.

| Control | Touch | Keyboard |
| --- | --- | --- |
| Fire | Fire (hold with the carbine) | Space |
| Aim down sight | Aim | F |
| Reload | Circular arrow | R |
| Swap blaster | Two arrows | Q |
| Scan for people | Radar | E |
| Throw a grenade | Canister | G |
| Throw a flashbang | Burst | B |

Everyone has a 100-point shield. Head tags do 1.7× damage and arms or legs 0.65×. At zero they are tagged out for 3 seconds.

Everyone has 2 grenades and 2 flashbangs per match. They land where the crosshair points and go off after 1.5 seconds. A grenade takes 70 shield from every enemy the camera sees near it. A flashbang turns their screen white for 3 seconds.

## Highlight clips

With **Record my highlights** on, the game keeps the few seconds around each of your tags and joins them into one video of up to 45 seconds. You can watch, save or share it on the results screen. It is made on the phone and never uploaded, and it is gone when the next round starts. The sound is the game's own, not the microphone. It needs Safari 16.4 or newer, or a current Chrome; where a phone can't record, the switch is hidden.

## How it works

| File | Job |
| --- | --- |
| `src/detector.js`, `src/detector.worker.js`, `src/model.js` | Run MoveNet on the camera image in a background thread, on the phone. No video is uploaded |
| `src/tracks.js` | Gives each person a stable id between frames |
| `src/hit.js` | Decides whether the crosshair is on a head, body or limb |
| `src/recorder.js` | Records highlights and builds the video file |
| `src/pan.js` | Follows camera movement, so a grenade stays on its spot |
| `src/match.js` | Rules, ammo, shields and score, with no screen or camera code |
| `src/blaster.js`, `src/fx.js`, `src/audio.js` | 3D blasters, effects and synthesised sound |
| `src/main.js` | Screens, controls and the frame loop |

Run the tests with `npm test`. Run `npm run bump` before pushing, so phones never mix cached old files with new ones.

## Limits today

- In a duel, anyone the camera sees counts as your opponent, so play where nobody else is around.
- In teams, players are told apart by clothes. Similar outfits, coloured light and long distance cause mix-ups, and a passer-by in similar clothes can be taken for a player.
- Ids are guesses from position. Someone who leaves view for more than 1.5 seconds comes back with a full shield.
- Low light, heavy zoom and very distant people make detection weaker.
- The detector also accepts people on posters and TV screens.

## Playing with friends

Tap **Play with friends**, create a room and send the link or the 4-letter code. When you are tagged, your screen turns orange and your blaster locks for 3 seconds, then you get a full shield and 1 second of protection.

- **Two players:** a duel. First to 5 tags wins.
- **Three to ten players:** two teams of up to five. Most tags in 5 minutes wins, and hits on teammates don't count.

With three or more, everyone's outfit is scanned in the lobby so the game can tell who was hit. The camera shows a name over each player it recognises. Phones see colours differently, so each one works out its own correction during play. The list of enemies at the top left comes from the server, so it is the same for everyone and shows who is out even when the camera can't tell. Give people different tops: the lobby warns when two look alike.

| File | Job |
| --- | --- |
| `server/room.js` | Match rules: teams, shields, tags, ammo and fire rate. The server decides every hit |
| `server/worker.js` | Cloudflare Worker with one Durable Object per room code. It never receives video |
| `src/outfit.js` | Turns clothes into 48 numbers and matches people to players. Only those numbers are shared, and only within the room |
| `src/net.js`, `src/versus.js` | The phone's side: connection, reconnecting, and the match |
| `src/config.js` | Address of the live server |

To try it locally, run `npm run server` and `npm start` in two terminals. To deploy, import this repo in Cloudflare (Workers & Pages, Create application) with the default settings; every push to `main` then updates the server. If the game moves to another address, add it to `ALLOWED_ORIGINS` in `wrangler.jsonc`.

## Third-party parts

- `model/`: MoveNet MultiPose Lightning by Google (Apache 2.0), as converted in [@vladmandic/human-models](https://www.npmjs.com/package/@vladmandic/human-models) 3.0.4 (MIT). Weights are repackaged as base64 JSON, values unchanged
- `vendor/tf.min.js`: TensorFlow.js 4.22.0 (Apache 2.0)
- `vendor/three.min.js`: three.js 0.188.0 (MIT)
- `fonts/`: Barlow Condensed (SIL Open Font License 1.1)
- `vendor/clip/`: [Mediabunny](https://mediabunny.dev) 1.66.8 and its AAC encoder (MPL 2.0). The encoder contains FFmpeg code (LGPL 2.1), see `vendor/clip/licenses`
