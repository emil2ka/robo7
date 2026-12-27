import {naturalModel} from './ch6-nature.js'
let sim
self.onmessage=({data})=>{
 if(data.name)sim=naturalModel(data.name)
 if(data.rule)sim.setRules(data.rule)
 if(data.tactic)sim.setTactic(data.tactic)
 for(let i=0;i<data.steps;i++)sim.step()
 self.postMessage({key:data.key,state:sim.state})
}
