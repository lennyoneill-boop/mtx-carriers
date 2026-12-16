import {useEffect,useState,useRef} from "react"
import {PhoneCall,Pause,Play,Check,ChevronRight} from "lucide-react"
import {extract,outcomes,ref} from "../lib/desk"
import type {Carrier,Command,Load} from "../lib/desk"

type Props = {queue:Carrier[], loads:Load[], back:()=>void, change:(cmd:Command,msg?:string)=>Promise<boolean>}
type Phase = "Ready"|"Ringing"|"Connected"|"Paused"|"Review call"|"Stopped"|"Failed"
type Outcome = typeof outcomes[number]

// This session only changes local practice data. It has no telephony dependency.
export default function Session({queue,loads,back,change}:Props){
 const [order]=useState(()=>[...queue].sort((a,b)=>Number(b.ramps==="Unknown")-Number(a.ramps==="Unknown")).map(x=>x.id))
 const list=order.map(i=>queue.find(x=>x.id===i)).filter((x):x is Carrier=>!!x)
 const [chosen,pick]=useState(0), c=list.find(x=>x.id===chosen)||list[0]
 const [phase,set]=useState<Phase>("Ready"), [auto,advance]=useState(true), [link,purpose]=useState(0)
 const [out,select]=useState<Outcome>("Spoke"),[note,write]=useState(""),[ok,accept]=useState(false)
 const [done,count]=useState(0),[scenario,simulate]=useState("Dispatcher answers"),[last,log]=useState("")
 const [saving,wait]=useState(false),lock=useRef(false)
 function update(s:string){write(s);accept(false)}
 function review(o:Outcome,s:string){update(s);select(o);set("Review call")}
 useEffect(()=>{
   if(phase!=="Ringing"||!c)return
   const id=setTimeout(()=>{
     if(scenario==="Connection error")set("Failed")
     else if(scenario==="No answer")review("No answer","No answer on this attempt.")
     else set("Connected")
   },1500)
   return ()=>clearTimeout(id)
 },[phase,c?.id,scenario])
 if(!c||phase==="Stopped")return <section className="card padded sim-body"><h2>{c?"Session stopped":"Queue complete"}</h2><p>{done} calls logged · {list.length} remaining. {last}</p><button className="btn" onClick={back}>Return to queue</button></section>
 const ready=["Ready","Paused","Failed"].includes(phase),wrap=phase==="Review call",connected=phase==="Connected"
 const patch=out==="Spoke"?extract(note):{}
 const fields=(["ramps","partial"] as const).filter(k=>patch[k]!==undefined&&c[k]!==patch[k])
 const ordered=[c,...list.filter(x=>x.id!==c.id)]
 async function save(block=false){
   if(lock.current||!(wrap||block&&connected))return
   lock.current=true;wait(true)
   const outcome=block?"Do not contact":out, text=block?"Dispatcher requested no contact.":note.trim()
   const saved=await change({type:"call",id:c.id,outcome,note:text,request:link||undefined,
      apply:outcome==="Spoke"&&fields.length>0&&ok},outcome==="Do not contact"?"Carrier suppressed · session paused":"Practice call logged")
   wait(false);lock.current=false
   if(!saved){review(outcome,text);return}
   log(c.name+" · "+outcome);count(i=>i+1);update("");select("Spoke");pick(0)
   simulate("Dispatcher answers");set(outcome==="Do not contact"?"Paused":auto?"Ringing":"Ready")
 }
 return <div className="split sim">
 <section className="card">
   <div className="padded sim-body">
    <div className="between"><h3>Session queue</h3><strong>{done} / {order.length}</strong></div>
    <progress value={done} max={order.length} aria-label="Calls saved"/>
    <small>{list.length} remaining · {last?"Last saved · "+last:"One dispatcher at a time"}</small>
   </div>
   <div className="sim-list">{ordered.map((x,i)=><button className={"row "+(!i?"highlight":"")} key={x.id}
    disabled={!ready||saving} onClick={()=>{pick(x.id);set("Ready")}}>
    <span><strong>{x.name}</strong><small>{x.lane} · {x.ramps==="Unknown"?"Check ramps":x.ramps==="No ramps"?"No ramps":"Ramps confirmed"}</small></span>
    {!i?<PhoneCall size={17}/>:<ChevronRight size={15}/>}</button>)}</div>
 </section>
 <section className="card padded sim-body">
  <div className="between"><span className="sim-mode">Simulated calls</span>
    <span className="sim-phase" aria-live="polite"><i className={connected?"green":""}/>{phase}</span></div>
  <div><h2>{c.name}</h2><small>{c.phone} · {c.lane} · {c.cross?"Cross-border":"Verify coverage"}</small></div>
  <div className="two">
   <label className="field">Purpose<select value={link} disabled={!ready} onChange={e=>purpose(+e.target.value)}>
   <option value={0}>Carrier development</option>{loads.filter(x=>x.code==="1/3"&&x.stage==="Sourcing").map(x=><option key={x.id} value={x.id}>{ref(x.id)} · {x.units[0].model}</option>)}</select></label>
   <label className="field">Practice outcome<select value={scenario} disabled={!ready} onChange={e=>simulate(e.target.value)}>
   <option>Dispatcher answers</option><option>No answer</option><option>Connection error</option></select></label>
  </div>
  <div className="inset"><strong>Can you take a single lift as a partial?</strong>
   <span>Confirm a step deck with ramps, driver handling, the last city served directly and the next available truck.</span>
   <small>On file · Ramps {c.ramps.toLowerCase()} · Partials {c.partial.toLowerCase()}</small></div>
  {ready&&<>{phase==="Failed"&&<p role="alert">Connection failed. No attempt saved. Change the practice outcome to retry.</p>}
   <div className="sim-actions"><button className="primary" onClick={()=>set("Ringing")}><Play/>{phase==="Paused"?"Resume session":phase==="Failed"?"Retry call":done?"Call next":"Start calling"}</button>
   <button className="btn" onClick={()=>set("Stopped")}>Stop session</button></div></>}
  {phase==="Ringing"&&<div className="sim-actions"><button className="btn" onClick={()=>set("Paused")}><Pause/> Pause</button><button className="text" onClick={()=>set("Stopped")}>Stop session</button></div>}
  {(connected||wrap)&&<>
   {wrap&&<label className="field">Disposition<select value={out} onChange={e=>{select(e.target.value as Outcome);accept(false)}}>{outcomes.map(x=><option key={x}>{x}</option>)}</select></label>}
   <div className="between"><strong>Call notes</strong><button className="text" onClick={()=>update("Has ramps. Takes partials. Runs this lane weekly. Confirm trailer and timing per load.")}>Use sample notes</button></div>
   <textarea value={note} maxLength={1000} aria-label="Call notes" placeholder="Has ramps. Takes partials…" onChange={e=>update(e.target.value)}/>
   {connected&&<div className="sim-actions"><button className="primary" onClick={()=>review("Spoke",note)}>End & review</button><button className="btn" onClick={()=>review("Callback",note||"Return call requested.")}>Callback</button>
    <button className="text" onClick={()=>save(true)} disabled={saving}>Do not contact</button></div>}
   {wrap&&<>{fields.length>0&&<div className="inset"><strong>Suggested profile changes</strong>
    {fields.map(k=><div key={k} className="between"><span>{k==="partial"?"Partials":"Ramps"}</span><strong>{c[k]} → {patch[k]}</strong></div>)}
    <label className="check"><input type="checkbox" checked={ok} onChange={e=>accept(e.target.checked)}/>Apply reviewed changes</label></div>}
   {out==="Do not contact"&&<strong>Saving will suppress the carrier and pause the session.</strong>}
   <div className="sim-actions"><button className="primary" disabled={saving||!note.trim()} onClick={()=>save()}><Check/>{out==="Do not contact"?"Suppress & pause":auto&&ordered[1]?"Save & call next":"Save call"}</button></div></>}
  </>}
  <label className="check"><input type="checkbox" checked={auto} onChange={e=>advance(e.target.checked)}/>Start the next simulated call after saving</label>
  <small>No telephone connection. Only practice records change. Leaving this view stops the session.</small>
 </section></div>
}
