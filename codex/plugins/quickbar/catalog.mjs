import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
function codexBin(){
 if(process.env.CODEX_CLI_PATH&&existsSync(process.env.CODEX_CLI_PATH))return process.env.CODEX_CLI_PATH
 const local=join(homedir(),'.codex','plugins','.plugin-appserver',process.platform==='win32'?'codex.exe':'codex')
 return existsSync(local)?local:'codex'
}
export async function installed(){
 const proc=spawn(codexBin(),['app-server','--listen','stdio://'],{stdio:['pipe','pipe','ignore'],windowsHide:true})
 const send=(method,id,params={})=>proc.stdin.write(JSON.stringify({method,id,params})+'\n')
 const timer=setTimeout(()=>proc.kill(),20000)
 try{
  send('initialize',1,{clientInfo:{name:'quickbar',version:'1.0.0'}})
  for await(const l of createInterface({input:proc.stdout})){
    const m=JSON.parse(l)
    if (m.error)throw Error(m.error.message)
    if(m.id===1){send('initialized');send('skills/list',2,{cwds:[process.cwd()],forceReload:true})}
    if(m.id===2)return m.result.data[0].skills.filter(s=>s.enabled!==false)
  }
  throw Error('Codex 未返回技能清单')
 }finally{clearTimeout(timer);proc.stdin.end();proc.kill()}
}