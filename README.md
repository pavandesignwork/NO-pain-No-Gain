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

One phone plays against the computer; two phones play against each other. If a phone drops out mid-match, the computer takes over until it rejoins.

If a phone can't load the page, allow Node.js through the computer's firewall. Some guest or public Wi-Fi networks stop devices from reaching each other; a phone hotspot works instead.

| Key | Action |
|---|---|
| WASD / arrows | Move |
| J / K / L | Punch / kick / grab |
| Space | Block. Tap fast to get up or kick out |
| I | Finisher (full Gain meter) |
| P | Pin a downed opponent |

Touch screens get on-screen buttons.

## Test

```bash
npm test
```

## Plan

- [x] Prototype: ring, three wrestlers, strikes, grab, block, stamina, pins, finishers, computer opponent
- [ ] Directional grapples, counters, rope throws, submissions, body-part damage
- [ ] Entrances, slow motion, commentary, music
- [x] 2-player with phones as controllers
- [ ] Career mode, create-a-wrestler
