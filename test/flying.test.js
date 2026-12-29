/* eslint-env mocha */

const { Physics, PlayerState } = require('prismarine-physics')
const { Vec3 } = require('vec3')
const expect = require('expect')

const idle = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false }

function makeWorld (data, Block, fill = 'air') {
  return {
    getBlock: (pos) => {
      const name = pos.y < 60 ? 'stone' : (pos.y < 100 ? fill : 'air')
      const block = Block.fromStateId(data.blocksByName[name].defaultState, 0)
      block.position = pos.clone()
      return block
    }
  }
}

function makePlayer (version, { flying = false, flyingSpeed = 0.05 } = {}, y = 80) {
  return {
    entity: {
      position: new Vec3(0.5, y, 0.5),
      velocity: new Vec3(0, 0, 0),
      onGround: false,
      isInWater: false,
      isInLava: false,
      isInWeb: false,
      isCollidedHorizontally: false,
      isCollidedVertically: false,
      elytraFlying: false,
      flying,
      flyingSpeed,
      yaw: Math.PI * 3 / 2,
      pitch: 0,
      effects: {},
      attributes: {}
    },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    version,
    inventory: { slots: [] }
  }
}

function run (data, Block, player, controls, ticks, world = makeWorld(data, Block)) {
  const physics = Physics(data, world)
  const state = new PlayerState(player, controls)
  for (let i = 0; i < ticks; i++) physics.simulatePlayer(state, world).apply(player)
  return player.entity
}

describe('server-granted creative flight', () => {
  const version = '26.4.1'
  const mcData = require('minecraft-data')(version)
  const Block = require('prismarine-block')(version)

  it('reads the server-owned flying flag and flying speed from the bot entity', () => {
    const player = makePlayer(version, { flying: true, flyingSpeed: 0.08 })
    const state = new PlayerState(player, idle)

    expect(state.flying).toBe(true)
    expect(state.flyingSpeed).toBe(0.08)
  })

  it('defaults absent ability fields to ordinary movement', () => {
    const player = makePlayer(version)
    delete player.entity.flying
    delete player.entity.flyingSpeed
    const state = new PlayerState(player, idle)

    expect(state.flying).toBe(false)
    expect(state.flyingSpeed).toBe(0.05)
  })

  it('holds altitude when flight is granted and falls when it is not', () => {
    const flying = run(mcData, Block, makePlayer(version, { flying: true }), idle, 40)
    const falling = run(mcData, Block, makePlayer(version), idle, 40)

    expect(flying.position.y).toBe(80)
    expect(flying.velocity.y).toBe(0)
    expect(falling.position.y).toBeLessThan(80)
  })

  it('damps the vertical velocity present at tick entry without applying gravity', () => {
    const player = makePlayer(version, { flying: true })
    player.entity.velocity.y = 1

    const entity = run(mcData, Block, player, idle, 1)

    expect(entity.position.y).toBeCloseTo(81, 10)
    expect(entity.velocity.y).toBeCloseTo(0.6, 10)
  })

  it('uses the abilities flying speed and doubles it while sprinting', () => {
    const controls = { ...idle, forward: true }
    const walk = run(mcData, Block, makePlayer(version, { flying: true }), controls, 1)
    const fall = run(mcData, Block, makePlayer(version), controls, 1)
    const sprint = run(mcData, Block, makePlayer(version, { flying: true }), { ...controls, sprint: true }, 1)

    expect(walk.velocity.x / fall.velocity.x).toBeCloseTo(2.5, 6)
    expect(sprint.velocity.x / walk.velocity.x).toBeCloseTo(2, 6)
  })

  it('climbs with jump and descends with sneak at three times the flying speed', () => {
    const climbing = run(mcData, Block, makePlayer(version, { flying: true }), { ...idle, jump: true }, 1)
    const descending = run(mcData, Block, makePlayer(version, { flying: true }), { ...idle, sneak: true }, 1)

    expect(climbing.position.y).toBeCloseTo(80.15, 6)
    expect(climbing.velocity.y).toBeCloseTo(0.09, 6)
    expect(descending.position.y).toBeCloseTo(79.85, 6)
    expect(descending.velocity.y).toBeCloseTo(-0.09, 6)
  })

  it('settles at 0.375 blocks per tick while holding jump', () => {
    const player = makePlayer(version, { flying: true })
    const controls = { ...idle, jump: true }
    run(mcData, Block, player, controls, 40)
    const before = player.entity.position.y

    const entity = run(mcData, Block, player, controls, 1)

    expect(entity.position.y - before).toBeCloseTo(0.375, 6)
  })

  for (const fluid of ['water', 'lava']) {
    it(`hovers in ${fluid} instead of applying fluid movement`, () => {
      const entity = run(mcData, Block, makePlayer(version, { flying: true }), idle, 40, makeWorld(mcData, Block, fluid))

      expect(entity.position.y).toBe(80)
      expect(entity.velocity.y).toBe(0)
      expect(fluid === 'water' ? entity.isInWater : entity.isInLava).toBe(true)
    })

    it(`still sinks in ${fluid} when flight is not granted`, () => {
      const entity = run(mcData, Block, makePlayer(version), idle, 40, makeWorld(mcData, Block, fluid))

      expect(entity.position.y).toBeLessThan(80)
    })
  }

  it('does not apply a water current while flying', () => {
    const flowingWorld = {
      getBlock: (pos) => {
        const state = pos.y === 80 && pos.x === 0
          ? mcData.blocksByName.water.defaultState
          : (pos.y === 80 && pos.x === 1 ? mcData.blocksByName.water.defaultState + 1 : mcData.blocksByName.air.defaultState)
        const block = Block.fromStateId(state, 0)
        block.position = pos.clone()
        return block
      }
    }
    const flying = run(mcData, Block, makePlayer(version, { flying: true }), idle, 1, flowingWorld)
    const swimming = run(mcData, Block, makePlayer(version), idle, 1, flowingWorld)

    expect(flying.position.x).toBe(0.5)
    expect(flying.velocity.x).toBe(0)
    expect(swimming.position.x).toBeGreaterThan(0.5)
  })

  for (const legacyVersion of ['26.2', '26.3']) {
    it(`keeps ordinary movement and supports granted flight on ${legacyVersion}`, () => {
      const data = require('minecraft-data')(legacyVersion)
      const LegacyBlock = require('prismarine-block')(legacyVersion)
      const flying = run(data, LegacyBlock, makePlayer(legacyVersion, { flying: true }), idle, 40)
      const falling = run(data, LegacyBlock, makePlayer(legacyVersion), idle, 40)

      expect(flying.position.y).toBe(80)
      expect(flying.velocity.y).toBe(0)
      expect(falling.position.y).toBeLessThan(80)
    })
  }
})
