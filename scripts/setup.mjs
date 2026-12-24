import {existsSync,copyFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
for(const dir of ['frontend','admin','backend','ml-service']){
 const file=dir+'/.env'
 if(!existsSync(file)) copyFileSync(file+'.example',file,1)
}
const run=(bin,...args)=>execFileSync(bin,args,{stdio:'inherit'})
run(process.execPath,process.env.npm_execpath,'install')
const py='ml-service/.venv/Scripts/python.exe'
if(!existsSync(py)) run(process.env.PYTHON || 'python','-m','venv','ml-service/.venv')
run(py,'-m','pip','install','-r','ml-service/requirements.lock')