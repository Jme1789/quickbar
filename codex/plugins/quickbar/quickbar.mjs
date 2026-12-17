import {installed} from './catalog.mjs'
import {parseFlow,withCommands,foundFlows,toolsOf,hasRules} from './flows.ts'
import {existsSync,readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
const [action='list',...args]=process.argv.slice(2)
const root=join(homedir(),'.claude','quickbar')
const flows=['','auto'].flatMap(dir=>{
 const folder=join(root,dir)
 return existsSync(folder)?readdirSync(folder).filter(n=>n.endsWith('.json')).map(n=>parseFlow(readFileSync(join(folder,n),'utf8'))):[]
})
const skills=(await installed()).filter(s=>existsSync(s.path)).map(s=>({...s,source:'user',plugin:s.name.includes(':')?s.name.split(':')[0]:undefined}))
function lookup(f,id){
 const name=id.replace(/^\//,'')
 const match=skills.find(s=>s.name===(f.plugin&&!name.includes(':')?f.plugin+':'+name:name))
 if(match)return {name:match.name,path:match.path}
}
const all=[...flows.map(f=>withCommands(f,skills)),...foundFlows(skills,flows)]
function tool(f,t){return t.run.startsWith('/')?lookup(f,t.run):{text:t.run}}
const items=all.flatMap(f=>toolsOf(f).map(t=>({f,t})))
const option=k=>{
 const i=args.indexOf(k)
 if(i===-1)return
 if(!args[i+1])throw Error('缺少参数 '+k)
 return args.splice(i,2)[1]
}
if(action==='resolve'){
 const id=option('--mode'),level=option('--level')
 let mode
 if(id==='off')mode='off'
 else if(id){
  const f=flows.find(f=>f.name===id&&hasRules(f))
  if(!f||level&&!f.levels.includes(level))throw Error('未知工作流或级别')
  const skill=f.rulesSkill&&lookup(f,f.rulesSkill)
  if(f.rulesSkill&&!skill)throw Error('工作流未安装')
  mode={name:f.name,level:level||f.level,skill,rules:f.rules}
 }
 if(level&&(!mode||mode==='off'))throw Error('请先选择工作流')
 const tools=args.map(id=>{
  const matches=items.filter(({t})=>t.nick===id||t.run===id||t.run==='/'+id)
  if(matches.length!==1)throw Error('短名不存在或重名 '+id)
  const {f,t}=matches[0],result=tool(f,t)
  if(!result)throw Error('Codex 未安装 '+t.run)
  return result
 })
 console.log(JSON.stringify({mode,tools},null,2))
}else if(action==='panel'||action==='bar'){
 const data=all.map(f=>({name:f.name,kind:f.kind,about:f.about,mode:hasRules(f)&&(!f.rulesSkill||!!lookup(f,f.rulesSkill)),levels:f.levels,level:f.level,
 groups:Object.entries({...f.groups,...(f.more.length?{'更多':f.more}:{})}).map(([group,ts])=>[group,ts.map(t=>({label:t.nick||t.run.slice(1),id:t.run.startsWith('/')?t.run:t.nick,tip:t.hint,ok:!!tool(f,t)}))])}))
 if(action==='bar'){console.log(JSON.stringify(data));process.exitCode=0}else{
 const dir=join(homedir(),'.codex','quickbar')
 mkdirSync(dir,{recursive:true})
 const file=join(dir,'QuickBar.html')
 writeFileSync(file,readFileSync(new URL('panel.html',import.meta.url),'utf8').replace('/*DATA*/',()=>JSON.stringify(data).replaceAll('<','\\u003c')))
 console.log(file)}
}else if(action==='list'){
 console.table(all.map(f=>({name:f.name,available:toolsOf(f).filter(t=>tool(f,t)).length,total:toolsOf(f).length,aliases:toolsOf(f).filter(t=>t.nick&&tool(f,t)).length})))
}else throw Error('使用 list、resolve 或 panel')