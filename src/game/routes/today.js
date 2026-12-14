// Formatting retained for the standalone worker's board tests.
import { shown } from './board.js'
const two = n=>String(n).padStart(2,'0')
export const time = n=>Math.floor(n/6000)+':'+two(Math.floor(n/100)%60)+'.'+two(n%100)

export function summit(read,board=shown[0]) {
  const best = read?.boards?.[board]?.rows?.[0]
  const day = board === 'day'
  if (!best) return [day ? 'No times yet today' : 'No times yet','','']
  return [day ? 'Best today' : 'Record',time(best.time),best.name]
}
