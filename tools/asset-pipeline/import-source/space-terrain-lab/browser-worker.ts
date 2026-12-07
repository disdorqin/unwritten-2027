import {createBrowserTerrainWorker,type WorkerRequest} from './browser-worker-core.ts';
const port=globalThis as unknown as {postMessage:(message:unknown,transfer?:ArrayBuffer[])=>void;onmessage:((event:{data:WorkerRequest})=>void)|null};
const handler=createBrowserTerrainWorker((message,transfer)=>port.postMessage(message,transfer??[]));
port.onmessage=e=>handler.receive(e.data);
