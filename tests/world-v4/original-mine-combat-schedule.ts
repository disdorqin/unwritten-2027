import {compactSurveyChain,surveyOriginalMineRoutes,type P} from './original-mine-route-survey';
import {originalSnakeSpawns} from '../../src/client/engine/world/original-r30-snake';
import {minerSpawns,snowGroupSpawns,snowSites} from '../../src/shared/original-mine-encounter-pins';

export async function buildOriginalMineCombatSchedule(){
 const members={...originalSnakeSpawns,...minerSpawns,...snowGroupSpawns};
 const targets=Object.fromEntries(Object.entries({...members,...snowSites}).map(([id,[east,north]])=>
  [id,{east,north,height:-91} satisfies P]));
 const survey=await surveyOriginalMineRoutes(targets);
 try{
  const routes:Record<string,P[]>={};
  for(const row of survey.rows){
   if(row.closestMetres>.22&&(Object.hasOwn(targets,row.name)||row.name==='crystalWinch'))
    throw Error('The original mine route does not reach '+row.name+'; retain its physical gates');
   routes[row.name]=row.chain;
  }
  return {routes,pickup:compactSurveyChain(routes.pickaxe!),members:Object.keys(members),sources:Object.keys(snowSites)};
 }finally{survey.release();}
}
