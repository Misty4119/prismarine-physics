/* eslint-env mocha */

const { Physics, PlayerState } = require('prismarine-physics')
const { Vec3 } = require('vec3')
const expect = require('expect')
const features = require('../lib/features.json')

const mcData = require('minecraft-data')('26.4.1')
const Block = require('prismarine-block')('26.4.1')
const noControls = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false }

function makeBlock (data, BlockType, name, pos) {
  const block = BlockType.fromStateId(data.blocksByName[name].defaultState, 0)
  block.position = pos.clone()
  return block
}

function makePlayer (version, position, velocity = new Vec3(0, 0, 0), onGround = false, yaw = Math.PI) {
  return {
    entity: {
      position,
      velocity,
      onGround,
      isInWater: false,
      isInLava: false,
      isInWeb: false,
      isCollidedHorizontally: false,
      isCollidedVertically: false,
      elytraFlying: false,
      yaw,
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

function runTick (data, world, player, controls = noControls) {
  const physics = Physics(data, world)
  physics.simulatePlayer(new PlayerState(player, controls), world).apply(player)
}

function flatWorld (data, BlockType, blockAt) {
  return {
    getBlock: (pos) => {
      const name = blockAt(pos) || (pos.y < 60 ? 'stone' : 'air')
      return makeBlock(data, BlockType, name, pos)
    }
  }
}

describe('Minecraft 26.4 physics', () => {
  it('marks the 26.4 physics features and carries unchanged 26.3 features forward', () => {
    const featureVersions = (name) => features.find(feature => feature.name === name).versions
    expect(mcData.version.version).toBe(779)
    expect(mcData.version.dataVersion).toBe(5141)
    expect(mcData.version.majorVersion).toBe('26.4')
    for (const feature of features.filter(item => item.versions.includes('26.1'))) {
      expect(feature.versions).toContain('26.4')
    }
    for (const name of ['fluidHeightFromFeet', 'shallowLavaMovement', 'sprintSurvivesMinorCollision']) {
      expect(featureVersions(name)).toContain('26.4')
    }
    for (const name of ['proportionalLiquidGravity', 'climbUsingJump', 'honeyblockJumpFactor', 'partialHeightSupportSample', 'climbableTrapdoor']) {
      expect(featureVersions(name)).toContain('26.4')
    }
    expect(featureVersions('velocityBlocksOnTop')).not.toContain('26.4')
  })

  it('applies vanilla ground friction on brittle ice', () => {
    expect(mcData.blocksByName.brittle_ice).toBeTruthy()
    const world = flatWorld(mcData, Block, (pos) => pos.y === 59 ? 'brittle_ice' : undefined)
    const player = makePlayer('26.4.1', new Vec3(0.5, 60, 0.5), new Vec3(0.5, -0.0784, 0), true)

    runTick(mcData, world, player)

    expect(player.entity.velocity.x).toBeCloseTo(0.5 * 0.98 * 0.91, 7)
  })

  it('detects water when its surface has crossed the feet', () => {
    const world = flatWorld(mcData, Block, (pos) => pos.y === 60 ? 'water' : undefined)
    const player = makePlayer('26.4.1', new Vec3(0.5, 60.85, 0.5))

    runTick(mcData, world, player)

    expect(player.entity.isInWater).toBe(true)

    for (const version of ['26.2', '26.3']) {
      const previousData = require('minecraft-data')(version)
      const PreviousBlock = require('prismarine-block')(version)
      const previousWorld = flatWorld(previousData, PreviousBlock, (pos) => pos.y === 60 ? 'water' : undefined)
      const previousPlayer = makePlayer(version, new Vec3(0.5, 60.85, 0.5))
      runTick(previousData, previousWorld, previousPlayer)
      expect(previousPlayer.entity.isInWater).toBe(false)
    }
  })

  it('uses shallow lava movement while preserving the 26.3 deep-lava path', () => {
    function lavaVelocity (version, y = 60.5) {
      const data = require('minecraft-data')(version)
      const VersionBlock = require('prismarine-block')(version)
      const world = flatWorld(data, VersionBlock, (pos) => pos.y <= 60 && pos.y > 50 ? 'lava' : undefined)
      const player = makePlayer(version, new Vec3(0.5, y, 0.5), new Vec3(0, 0.1, 0))

      runTick(data, world, player)

      return { player, velocity: player.entity.velocity.y }
    }

    const modern = lavaVelocity('26.4.1')
    const deep = lavaVelocity('26.4.1', 60.1)
    const previousVersions = ['26.2', '26.3'].map(version => lavaVelocity(version))
    expect(modern.player.entity.isInLava).toBe(true)
    expect(modern.velocity).toBeCloseTo(0.055, 6)
    expect(deep.player.entity.isInLava).toBe(true)
    expect(deep.velocity).toBeCloseTo(0.03, 6)
    for (const previous of previousVersions) {
      expect(previous.player.entity.isInLava).toBe(true)
      expect(previous.velocity).toBeCloseTo(0.03, 6)
    }
  })

  it('keeps sprint through the first minor wall contact and stops after a full collision', () => {
    const world = flatWorld(mcData, Block, (pos) => pos.z === 5 && pos.y < 62 ? 'stone' : undefined)
    const player = makePlayer('26.4.1', new Vec3(0.5, 60, 3.5), new Vec3(0, -0.0784, 0), true)
    const controls = { ...noControls, forward: true, sprint: true }

    for (let i = 0; i < 20 && !player.entity.isCollidedHorizontally; i++) runTick(mcData, world, player, controls)
    expect(player.entity.isCollidedHorizontally).toBe(true)
    expect(player.entity.minorHorizontalCollision).toBe(true)
    expect(player.entity.isSprinting).toBe(true)

    runTick(mcData, world, player, controls)
    expect(player.entity.minorHorizontalCollision).toBe(false)
    expect(player.entity.isSprinting).toBe(true)

    runTick(mcData, world, player, controls)
    expect(player.entity.isSprinting).toBe(false)
  })

  it('classifies narrow wall brushes by their angle to the wanted movement', () => {
    for (const [angle, minor] of [[4, true], [12, false]]) {
      const world = flatWorld(mcData, Block, (pos) => pos.x === -1 && pos.y < 62 ? 'stone' : undefined)
      const yaw = Math.PI - angle * Math.PI / 180
      const player = makePlayer('26.4.1', new Vec3(0.5, 60, 0.5), new Vec3(0, -0.0784, 0), true, yaw)
      const controls = { ...noControls, forward: true, sprint: true }
      let moved = new Vec3(1, 0, 0)

      for (let i = 0; i < 60 && !(player.entity.isCollidedHorizontally && moved.x === 0); i++) {
        const before = player.entity.position.clone()
        runTick(mcData, world, player, controls)
        moved = player.entity.position.minus(before)
      }

      expect(player.entity.isCollidedHorizontally).toBe(true)
      expect(player.entity.minorHorizontalCollision).toBe(minor)
      runTick(mcData, world, player, controls)
      expect(player.entity.isSprinting).toBe(minor)
    }
  })
})
