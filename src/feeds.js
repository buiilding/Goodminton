import { v } from './math.js'
import { launch } from './flight.js'

// Initial velocity settings only. No correction once released.
export const feeds = {
  'High lift': [21.85, 46, 2.92, 1.15],
  // Fixed practice-machine setting; never adjusted to the selected clip or pose.
  'Recorded clear feed': [27, 46, 4.3, 1.15],
  'Timed clear feed': [22, 46, 3.8, 1.15],
  'Flat drive': [26, 9, 9, 1.62],
  'Net feed': [12, 21, 0, 1.25],
  'Rear corner': [39, 48, 12, 1.25],
  'Front left': [12.4, 26, -19, 1.25],
  'Smash defense': [32, -11, -10, 2.85],
  Defense: [29, -3, -6, 2.7],
  Backhand: [23, 12, -5.8, 1.6],
}
export const machineZ = -3.35
export function feed([speed, elevation, azimuth, y]) {
  const e = (elevation * Math.PI) / 180,
    a = (azimuth * Math.PI) / 180
  return launch(
    v(0, y, machineZ),
    v(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(e) * Math.cos(a)).multiplyScalar(speed),
  )
}
