// Tests for the car list (src/main/cars.js) and finding the Assetto Corsa
// folder (src/main/acFolder.js), including cars moved to another drive with
// a junction (mklink /J). Each test builds a tiny fake Assetto Corsa folder
// in the system's temp folder.

import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resolveAcRoot } from '../src/main/acFolder.js'
import { listCars } from '../src/main/cars.js'

let temp
let acRoot
let cars
let otherDrive

/** A car folder with a model and a name. */
async function makeCar(dir, name) {
  await mkdir(join(dir, 'ui'), { recursive: true })
  await writeFile(join(dir, 'ui', 'ui_car.json'), JSON.stringify({ name, brand: 'Test' }))
  await writeFile(join(dir, 'model.kn5'), 'kn5')
}

/** A junction at `path` that leads to `target` (elsewhere than Windows: a folder link). */
const junction = (target, path) => symlink(target, path, 'junction')

/** A junction whose target is gone, like a car on an external drive that isn't plugged in. */
async function brokenJunction(path) {
  const target = join(otherDrive, 'gone')
  await mkdir(target)
  await junction(target, path)
  await rm(target, { recursive: true })
}

beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), 'editrace-cars-'))
  acRoot = join(temp, 'assettocorsa')
  cars = join(acRoot, 'content', 'cars')
  otherDrive = join(temp, 'other_drive')
  await mkdir(cars, { recursive: true })
  await mkdir(otherDrive)
  await makeCar(join(cars, 'here_car'), 'Here')
})

afterEach(() => rm(temp, { recursive: true, force: true }))

describe('listCars', () => {
  it('lists a car whose folder is a junction to another drive', async () => {
    await makeCar(join(otherDrive, 'moved_car'), 'Moved')
    await junction(join(otherDrive, 'moved_car'), join(cars, 'moved_car'))
    const { cars: list, unreachable } = await listCars(acRoot)
    expect(list.map((c) => [c.id, c.name, c.defaultKn5])).toEqual([
      ['here_car', 'Here', 'model.kn5'],
      ['moved_car', 'Moved', 'model.kn5']
    ])
    expect(unreachable).toBe(0)
  })

  it('counts junctions to a drive that is not connected, instead of failing', async () => {
    await brokenJunction(join(cars, 'unplugged_car'))
    const result = await listCars(acRoot)
    expect(result.cars.map((c) => c.id)).toEqual(['here_car'])
    expect(result.unreachable).toBe(1)
  })

  it('a whole cars folder moved with a junction works like a normal one', async () => {
    await rm(cars, { recursive: true })
    await makeCar(join(otherDrive, 'cars', 'far_car'), 'Far')
    await junction(join(otherDrive, 'cars'), cars)
    expect((await listCars(acRoot)).cars.map((c) => c.id)).toEqual(['far_car'])
    expect(await resolveAcRoot(acRoot)).toBe(acRoot)
  })

  it('explains a cars folder that links to a drive that is not connected', async () => {
    await rm(cars, { recursive: true })
    await brokenJunction(cars)
    await expect(listCars(acRoot)).rejects.toMatchObject({ code: 'CARS_DRIVE_MISSING' })
    await expect(resolveAcRoot(acRoot)).rejects.toMatchObject({ code: 'CARS_DRIVE_MISSING' })
  })

  it('explains an Assetto Corsa folder that is gone (moved, or its drive unplugged)', async () => {
    await expect(listCars(join(temp, 'not_here'))).rejects.toMatchObject({
      code: 'AC_FOLDER_MISSING',
      message: expect.stringMatching(/can't be found.*Try again/)
    })
  })

  it('counts folders without a model', async () => {
    await mkdir(join(cars, 'dlc_badge_only', 'ui'), { recursive: true })
    expect((await listCars(acRoot)).hiddenWithoutModel).toBe(1)
  })
})

describe('resolveAcRoot', () => {
  it('walks up from content\\cars, and says which folder to pick when it is wrong', async () => {
    expect(await resolveAcRoot(cars)).toBe(acRoot)
    await expect(resolveAcRoot(otherDrive)).rejects.toMatchObject({ code: 'NOT_AC_FOLDER' })
  })
})
