[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/RezaHdyt/harbor-kickoff-soccer/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/RezaHdyt/harbor-kickoff-soccer/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

# Harbor Kickoff — 5v5 Soccer

A top-down 5v5 soccer game built for the make.fun bounty
[best-soccer-game-20261207-1600](https://make.fun/bounty/best-soccer-game-20261207-1600).

You lead the **Harbor Blues** against the AI **Ember Reds** over two 60-second
halves on a fully marked pitch: centre circle, penalty boxes, corner arcs and
two netted goals. Build attacks with passes, press to win the ball back, charge
rising shots past a keeper who catches and parries — and mind your stamina:
sprinting everywhere leaves tired legs, so the patient passing team wins.

## How to play

- **WASD / Arrow keys** — move your highlighted player (control auto-switches
  to the Blue nearest the ball)
- **Shift** — sprint. Sprinting drains stamina (the bar under your player and
  in the bottom HUD); a tired player runs slower, an exhausted one much slower.
  Ease off to recover.
- **Mouse** — aim passes and shots (dashed line + reticle)
- **Left click / J** — pass to the best-placed teammate toward your aim;
  when defending, J (or click) lunges into a tackle
- **L** — through ball: play a teammate sprinting into a forward run (watch
  the cyan run arrows) into the space ahead of the run
- **Hold Space / right-click** — charge a shot, release to strike. While
  charging, sweep the mouse sideways or hold A/D to curl the shot around the
  keeper (the dotted preview bends live). A hard shot also rises: the ball
  grows and its shadow separates as it flies.
- **Q / Tab** — switch the controlled player manually
- **P** — pause · **R** — restart / rematch · **Enter / click** — kick off

## Match rules

- Two halves of 60 seconds; teams swap ends at half time.
- Kickoff after every goal; the conceding team restarts.
- Ball over the touchline: throw-in. Over the goal line: corner or goal kick
  depending on the last touch. A tackle from behind can concede a free kick.
- Shots can hit the post; keepers dive, catch tame shots and parry fierce ones.
- Full time shows the final score plus shots, shots on target, possession,
  passes, tackles and fouls, with a one-key rematch.

## Features

- Complete pitch: striped grass, halfway line, centre circle, penalty and
  six-yard boxes, penalty spots and arcs, corner arcs, netted goals with posts.
- Two 5-player teams (keeper, two defenders, midfielder, forward) with shirt
  numbers, facing indicators, shadows and a highlighted controlled player.
- Coordinated AI pressing: the nearest Red presses the carrier, the second
  contains the forward passing lane, the rest tight-mark or hold zones —
  and pressing sprints drain AI stamina too, so tired legs press slower.
  Teammates make forward runs (cyan arrows) and AI carriers play through
  balls into them or bend curl shots around the keeper, who reads the bend.
- Sprint stamina for every player, shown as a bar under all ten players,
  rewarding built-up attacks over ball-chasing.
- A crowd strip along the touchline with a rolling Mexican wave and waving
  flags that erupts — leaping, arms up, confetti — when a goal goes in, and
  groans at a shot off the post.
- Synthesised WebAudio sound: referee whistle, boot on ball, post ping, keeper
  saves and the goal cheer. No audio files, no libraries, no network requests:
  plain canvas and ES modules that run offline.

## Run it

```
node serve.ts
```

then open <http://localhost:8080>. Screenshot scenes:
`?shot=kickoff|attack|goal|fulltime&seed=1`; a headless autopilot match:
`?auto=1&fast=20&seed=1`.

## Layout

- `game/src/config.js` — pitch, teams, stamina and ball tuning
- `game/src/world.js` — match simulation: physics, AI, restarts, clock
- `game/src/render.js` — pitch, crowd, players, HUD and screens
- `game/src/input.js` — keyboard and mouse intent
- `game/src/audio.js` — synthesised match sounds
- `game/src/shots.js` — screenshot staging and the playtest autopilot
- `game/src/main.js` — boot and the fixed-step loop
