export async function readiness():Promise<Record<string,boolean>>{
 const base=new URL(process.env.NEXT_PUBLIC_API_URL || '')
 if(!['http:','https:'].includes(base.protocol)) throw Error('Invalid API URL')
 try{
 const res=await fetch(base.href.replace(/\/$/,'')+'/health',{cache:'no-store',signal:AbortSignal.timeout(6500)})
 if(res.status!==503&&!res.ok)return {}
 return (await res.json()).data??{}
 }catch{return {backend:false}}
}