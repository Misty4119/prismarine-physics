# prismarine-physics

[![NPM version](https://img.shields.io/npm/v/prismarine-physics.svg)](https://www.npmjs.com/package/prismarine-physics)
[![CI](https://github.com/Misty4119/prismarine-physics/actions/workflows/ci.yml/badge.svg)](https://github.com/Misty4119/prismarine-physics/actions/workflows/ci.yml)
[![Discord](https://img.shields.io/badge/chat-on%20discord-brightgreen.svg)](https://discord.gg/GsEFRM8)
[![Gitter](https://img.shields.io/badge/chat-on%20gitter-brightgreen.svg)](https://gitter.im/PrismarineJS/general)

[![Try it on gitpod](https://img.shields.io/badge/try-on%20gitpod-brightgreen.svg)](https://gitpod.io/#https://github.com/Misty4119/prismarine-physics)

Provide the physics engine for minecraft entities

## Installation and repository guides

Install the published package with npm install prismarine-physics. The 26.2, 26.3, and 26.4.1 feature data in this source tree is newer than the current published package; use the sibling checkout described in CONTEXT.md when reproducing the fork's compatibility work.

- [Agent instructions](AGENTS.md)
- [Repository context](CONTEXT.md)
- [Security policy](SECURITY.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Contributing guide](CONTRIBUTING.md)

For development, run npm install, npm run lint, and npm test from the repository root. This package does not declare a Node.js engine requirement. Version differences are data-driven through lib/features.json. The [contributing guide](CONTRIBUTING.md) records the exact 26.3 and 26.4.1 data sources and focused checks.

## Usage

```js
const { Physics, PlayerState } = require('prismarine-physics')
const { Vec3 } = require('vec3')

const mcData = require('minecraft-data')('1.13.2')
const Block = require('prismarine-block')('1.13.2')

const physics = Physics(mcData, world)
const controls = {
  forward: false,
  back: false,
  left: false,
  right: false,
  jump: false,
  sprint: false,
  sneak: false
}
const player = {
    entity: {
      position: pos,
      velocity: new Vec3(0, 0, 0),
      onGround: false,
      isInWater: false,
      isInLava: false,
      isInWeb: false,
      isCollidedHorizontally: false,
      isCollidedVertically: false,
      elytraFlying: false,
      yaw: 0,
      pitch: 0
    },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0
  }
const playerState = new PlayerState(player, controls)

while (!player.entity.onGround) {
  // simulate 1 tick of player physic, then apply the result to the player
  physics.simulatePlayer(playerState, world).apply(player)
}
```

See `examples/` for more.


## API

### Physics

#### simulatePlayer(playerState, world)
- playerState : instance of the PlayerState class
- world : interface with a function `getBlock(position)` returning the prismarine-block at the given position

Simulates one tick and mutates the supplied PlayerState. Position and velocity use blocks per tick; yaw and pitch use radians. Minecraft 26.3 and 26.4.1 use versioned feature gates for Poplar trapdoors, support-block movement, fluids, sprint collisions, and Brittle Ice friction. The physics also consumes server-granted flight state when the bot exposes it. The world must return blocks with the collision shapes, properties, and positions consumed by the simulator.

### PlayerState

A player state is an object containing the properties:

Read / Write properties:
- pos : position (vec3) of the player entity
- vel : velocity (vec3) of the player entity
- onGround : (boolean) is the player touching ground ?
- isInWater : (boolean) is the player in water ?
- isInLava : (boolean) is the player in lava ?
- lavaHeight : (number, 26.4.1) fluid height above the bottom of the player's box
- isInWeb : (boolean) is the player in a web ?
- isCollidedHorizontally : (boolean) is the player collided horizontally with a solid block ?
- minorHorizontalCollision : (boolean, 26.4.1) whether the latest horizontal collision stayed within the sprint-preserving angle
- isSprinting : (boolean, 26.4.1) simulated sprint state after forward-input and collision rules
- isCollidedVertically : (boolean) is the player collided vertically with a solid block ?
- elytraFlying : (boolean) is the player elytra flying ?
- jumpTicks : (integer) number of ticks before the player can auto-jump again
- jumpQueued : (boolean) true if the jump control state was true between the last tick and the current one
- fireworkRocketDuration : (number) how many ticks of firework boost are remaining ?

Read only properties:
- flying : (boolean) server-granted creative flight state, defaulting to false when absent
- flyingSpeed : (number) server-granted flight speed, defaulting to 0.05 when absent
- yaw : (float) the yaw angle, in radians, of the player entity
- pitch: (float) the pitch angle, in radians, of the player entity
- control : (object) control states vector with properties:
  - forward
  - back
  - left
  - right
  - jump
  - sprint
  - sneak
