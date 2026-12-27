// Vite упаковывает этот модуль в Blob, в том числе для file://.
import {createPlanner} from '../algo/route.js'
import {createTerrainLearner} from '../algo/terrain.js'

function solve(params){
 if(params.algo==='terrain'){
  const s=createTerrainLearner(params).run()
  return {algo:'terrain',path:s.modelPath,start:s.demoPath[0],goal:s.demoPath.at(-1),weights:s.bestWeights,steps:s.iteration,reached:true,knewMap:true,frames:[]}
 }
 const planner=createPlanner(params),s=planner.state,frames=[]
 if(s.algo==='aco'){
  while(!s.done){
   planner.step()
   const field=new Float32Array(48*32)
   for(let i=0;i<field.length;i++){
    const k=(i%48)*4+(i/48|0)*768
    field[i]=Math.max(s.pheromone[k],s.pheromone[k+3],s.pheromone[k+576],s.pheromone[k+579])
   }
   frames.push({field,path:s.path,metres:s.pathLengthM})
  }
 }else if(s.algo==='fog_astar'){
  // Первая встреча с клеткой задаёт момент снятия тумана.
  const seen=new Uint16Array(s.grid.length).fill(65535)
  while(!s.done){
   planner.step(4)
   for(let i=0;i<seen.length;i++)if(s.knownGrid[i]&&seen[i]===65535)seen[i]=s.steps
   frames.push({step:s.steps,plan:s.plannedPath,count:s.replanCount})
  }
  s.seen=seen
 }else if(s.algo==='astar'||s.algo==='dijkstra'){
  while(!s.done){
   planner.step(s.algo==='astar'?320:800)
   frames.push({field:s.cellState.slice(),count:s.expanded})
  }
 }else planner.run()
 return {...s,frames,baseGrid:null,cellState:null,pheromone:null}
}
self.onmessage=({data:{serial,params}})=>{
 try{self.postMessage({serial,result:solve(params)})}
 catch(e){self.postMessage({serial,error:e.message})}
}
