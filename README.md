# No Pain No Gain

An original 3D arcade wrestling game that runs in the browser. Taking hits fills your Gain meter; a full meter unlocks your finisher.

## Play locally

You need [Node.js](https://nodejs.org) 18 or newer, and an internet connection (Three.js loads from a CDN).

```bash
npm install
```

```bash
npm start
```

Then open http://localhost:8000 on the computer that drives the big screen.

## Phones as controllers

1. Put the phones on the same Wi-Fi as the computer.
2. Scan the QR code on the game screen with each phone.
3. Pick a wrestler on the phone and press **Start match**.

Up to four phones fight in a free-for-all: a 3-count eliminates a fighter, hitting the pinner breaks up a pin, and the last one standing wins. On the screen, choose 2, 3 or 4 fighters; the computer fills empty places. If a phone drops out mid-match, the computer takes over until it rejoins.

If a phone can't load the page, allow Node.js through the computer's firewall. Some guest or public Wi-Fi networks stop devices from reaching each other; a phone hotspot works instead.

| Key | Action |
|---|---|
| WASD / arrows | Move |
| J / K / L | Punch / kick / grab |
| Space | Block. Tap fast to get up or kick out |
| I | Finisher (full Gain meter) |
| P | Pin a downed opponent |

Touch screens get on-screen buttons.

## Put it online (GitHub Pages)

1. Make the repository public (**Settings → General → Change visibility**). Pages on a private repository needs a paid GitHub plan.
2. **Settings → Pages → Build and deployment**: choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
3. After a minute or two the game is at https://pavandesignwork.github.io/NO-pain-No-Gain/

There is no game server on Pages: phones connect straight to the screen (WebRTC), introduced by the free [PeerJS](https://peerjs.com) service. Keeping the phones on the same Wi-Fi as the screen works best.

## Put it online (Render)

No computer setup needed to play: open one link on the big screen and scan the QR code. Phones can be on any network.

1. Open https://render.com/deploy?repo=https://github.com/pavandesignwork/NO-pain-No-Gain
2. Sign in with GitHub and approve the deploy. `render.yaml` holds the settings.
3. When it finishes, open the `onrender.com` address Render shows.

On the free plan the site sleeps after 15 minutes without traffic and takes about a minute to wake up.

## Ladder and table

- **Ladder:** press Grab next to it (with nobody in grab range) to pick it up. Punch or Kick swings it. It breaks after three landed swings, and you drop it if you're hit.
- **Dive:** while carrying the ladder, press Grab to stand it up. Press Grab beside it to climb, then Punch to dive onto the nearest rival (Block climbs down). A hit knocks you off, and a dive that misses hurts you.
- **Table:** grab or finish an opponent who is close to it to put them through it for extra damage.

Both are replaced a little while after they break.

## Entrances and music

Each wrestler walks down the ramp to their own theme before the bell. Press any button to skip. The music is synthesised in the browser. Browsers block sound until somebody clicks or presses a key on the game screen, so do that once if you start matches from a phone. **M** mutes.

## Test

```bash
npm test
```

## Plan

- [x] Prototype: ring, three wrestlers, strikes, grab, block, stamina, pins, finishers, computer opponent
- [ ] Directional grapples, counters, rope throws, submissions, body-part damage
- [x] Entrances and music
- [ ] Slow motion, commentary
- [x] Up to 4 players with phones as controllers, free-for-all
- [ ] Career mode, create-a-wrestler
