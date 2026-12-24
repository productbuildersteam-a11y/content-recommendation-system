import {config} from 'dotenv'
import net from 'node:net'
import {spawn} from 'node:child_process'
const name=process.argv[2]
process.chdir(name==='ml'?'ml-service':name)
config({quiet:true})
const {PORT,HOST,NEXT_PUBLIC_API_URL}=process.env
if(!Number.isInteger(+PORT)||+PORT<1||+PORT>65535) throw Error('Invalid PORT')
const host=name==='ml'?HOST:'localhost'
const probe=net.createServer()
probe.listen(+PORT,host,()=>probe.close(()=>{
 let cmd=process.execPath,args
 if(name==='ml'){
 cmd='.venv/Scripts/python.exe'
 args=['-m','uvicorn','app.main:app','--host',host,'--port',PORT,'--reload']
 }else if(name==='backend') args=[requirePath('tsx/cli'),'watch','src/server.ts']
 else {
 if(!/^https?:$/.test(new URL(NEXT_PUBLIC_API_URL).protocol)) throw Error('Invalid API URL')
 args=[requirePath('next/dist/bin/next'),'dev','--webpack','-H',host,'-p',PORT]
 }
 spawn(cmd,args,{stdio:'inherit'}).on('exit',code=>process.exit(code??1))
}))
import {createRequire} from 'node:module'
const requirePath=createRequire(import.meta.url).resolve