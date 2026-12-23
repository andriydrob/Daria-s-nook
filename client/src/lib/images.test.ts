import { expect, it } from 'vitest'
import { cropAround } from './images'

it('keeps the chosen square inside the photo', () => {
  expect(cropAround(400, 200, 1, 200, 100)).toEqual({ x: 100, y: 0, size: 200 })
  expect(cropAround(400, 200, 2, 0, 999)).toEqual({ x: 0, y: 100, size: 100 })
  expect(cropAround(400, 200, 2, 999, 0)).toEqual({ x: 300, y: 0, size: 100 })
})
