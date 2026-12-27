# No Pain No Gain

An original 3D arcade wrestling game that runs in the browser. Taking hits fills your Gain meter; a full meter unlocks your finisher.

## Play locally

```bash
npm start
```

Then open http://localhost:8000. Three.js loads from a CDN, so you need to be online.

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
- [ ] 2-player, career mode, create-a-wrestler
