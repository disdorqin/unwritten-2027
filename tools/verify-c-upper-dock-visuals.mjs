/** Isolated cloud-capable PlayCanvas native decode smoke; no claim of GPU or gameplay. */
import {createServer} from 'vite';
import {chromium} from 'playwright';
const server=await createServer({configFile:false,root:process.cwd(),logLevel:'error',server:{host:'127.0.0.1',port:0},optimizeDeps:{include:['playcanvas','three']},
 plugins:[{name:'dock-smoke-entry',configureServer(s){s.middlewares.use('/dock-smoke',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Upper dock decoder test</title>');});}}]});
let b;try{
 await server.listen();b=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const page=await b.newPage();await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/dock-smoke');
 const result=await page.evaluate(async()=>{const {run}=await import('/tests/browser/original-upper-dock-smoke.mjs');const {testCabins}=await import('/tests/browser/original-upper-cabin-smoke.mjs');return {docks:await run(),cabins:await testCabins()}});
 console.log(JSON.stringify(result));
}finally{await b?.close();await server.close();}
