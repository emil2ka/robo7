import {beats} from './ch2-beats.js'
import {makeField} from './ch2-field.js'
import {makeHangar} from './ch2-hangar.js'

const steps=Object.fromEntries(beats.map(b=>[b.id,b]))
export {beats}
export const worlds={
 hangar:env=>makeHangar(env,steps),
 field2:env=>makeField(env,steps)
}