/** Read bounded bytes before allocating/decoding JSON. Shared by backend handlers only. */
export async function boundedJson(req:Request,maxBytes:number):Promise<unknown>{
 const declared=req.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))throw new BodyError(413);
 const reader=req.body?.getReader();if(!reader)throw new BodyError(400);const chunks:Uint8Array[]=[];let length=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;length+=value.byteLength;if(length>maxBytes){await reader.cancel();throw new BodyError(413);}chunks.push(value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new BodyError(400);}
}
export class BodyError extends Error {constructor(readonly status:number){super('invalid_request_body');}}
