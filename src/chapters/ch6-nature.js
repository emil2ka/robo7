import {createBoids,createAntForaging,createFootball} from '../algo/nature.js'
export function naturalModel(name){
 const sim=name==='ants'?createAntForaging({maxSteps:8000}):name==='birds'?createBoids({maxSteps:8000}):createFootball({maxSteps:8000})
 if(name==='ants')for(let i=0;i<85;i++)sim.step()
 return sim
}
