"use client"
import {useState, useMemo} from "react"
import {Plus,ExternalLink,Truck,BookOpen,ChevronRight,Check,Search,Trash2,Copy,Pencil,RotateCcw,SlidersHorizontal,FileCheck2,Camera,MapPin,Mail} from "lucide-react"
import {serviceFor,mailFor,names,active,ref} from "../lib/desk"
import {who} from "../lib/ops"
import {fmtTime} from "../lib/time"
import type {Desk,Load,Plan,Command,MailRules} from "../lib/desk"
import {norm,ft,sizes,boxText,isFull,screen,groups,defaultLayout} from "../lib/measure"
import type {Layout} from "../lib/measure"
import {drawing} from "../lib/drawings.mjs"
import db from "../lib/models.json"
type Unit=Plan["units"][number]
type Change=(cmd:Command,msg?:string)=>Promise<boolean>
type Info=typeof db.models[number]
type Source=typeof db.stockExamples[number]
type Option={name:string;kind:string; info?:Info; listing?:Source; prior?:Unit; city?:string; date?:number; note?:string}
const families:Record<string,string>=db.families
const modelName=(m:Info)=>m.make+" "+m.model
const index=new Map(db.models.map(m=>[norm(modelName(m)),m]))
const aliases:Record<string,string>={skyjacksjiii3219:"skyjacksj3219"}
const byName=(name:string)=>index.get(Object.hasOwn(aliases,norm(name))?aliases[norm(name)]:norm(name))
const sampleKinds:Record<string,string>={skyjacksj46aj:"art",jlg600s:"stick",jlg450aj:"art",genies60:"stick",jlg800s:"stick"}
export function kindOf(u:Pick<Unit,"model"|"kind">):string{
 if(u.kind&&Object.hasOwn(families,u.kind)) return u.kind
 const n=norm(u.model)
 return byName(u.model)?.kind || (Object.hasOwn(sampleKinds,n)?sampleKinds[n]:"unknown")
}
const makeOf=(model:string)=>byName(model)?.make||db.models.find(m=>norm(model).startsWith(norm(m.make)))?.make||""
function art(u:Pick<Unit,"model"|"kind">){return drawing(kindOf(u),makeOf(u.model))}
export function Thumb({u,large=false}:{u:Pick<Unit,"model"|"kind">;large?:boolean}){
 const {graphic,viewBox}=art(u)
 // The SVG generator receives only allowlisted family and manufacturer identifiers.
 return <span className={"eq-icon"+(large?" large":"")} title={families[kindOf(u)]} role="img" aria-label={families[kindOf(u)]}>
  <svg aria-hidden="true" viewBox={viewBox.join(" ")} preserveAspectRatio="xMidYMid meet" dangerouslySetInnerHTML={{__html:graphic}}/>
 </span>
}
export function Strip({units,mini=false}:{units:Unit[];mini?:boolean}){
 const set=[...new Map(units.map(u=>[norm(u.model),u])).values()]
 return <span className={"eq-strip"+(mini?" small":"")+(set.length>1?" pair":"")}>
 {set.slice(0,2).map((u,i)=><Thumb key={i} u={u}/>)}{set.length===1&&units.length>1&&<b>×{units.length}</b>}{set.length>2&&<b>+{set.length-2}</b>}
 </span>
}
const display=(n:number)=>n>0?n.toLocaleString("en-CA")+" lb":"Weight pending"
const inches=(n:number)=>n>0?n+" in":"—"
function selectOption(o:Option,drop:number):Unit{
 const spec=o.info?.spec,prior=o.prior
 const size=prior?sizes(prior):{length:spec?.lengthIn||0,width:spec?.widthIn||0,height:spec?.heightIn||0}
 return {model:o.name,kind:o.kind,stock:o.listing?.stock||prior?.stock||"",serial:prior?.serial||"",year:String(o.listing?.year||prior?.year||""),
  options:prior?.options||"",drop,dimensions:isFull(size)?boxText(size):"",size,weight:prior?prior.weight:spec?.weightLb||0,
  evidence:prior?"Prior request · recheck":spec?.title||"",confirmed:false,yardPending:!!o.city}
}
const options:Option[]=[
 ...db.stockExamples.map(listing=>{const info=db.models.find(m=>m.id===listing.modelId)!;return {name:modelName(info),kind:info.kind,info,listing,city:listing.listedCity}}),
 ...db.models.map(info=>({name:modelName(info),kind:info.kind,info}))
]
function saved(d:Desk):Option[]{
 const seen=new Set<string>()
 return d.loads.filter(l=>!l.events.some(e=>e.text==="Sample request received")||l.units.some(u=>u.confirmed===true||u.stock||u.serial)).sort((a,b)=>b.created-a.created).flatMap(l=>l.units.flatMap(prior=>{
   const id=[prior.model,prior.stock,prior.serial].map(x=>norm(x||"")).join("-")
   if(seen.has(id)||!prior.model)return []
   seen.add(id)
   return [{name:prior.model,kind:kindOf(prior),info:byName(prior.model),prior,city:l.stops[0]?.city,date:l.created,note:ref(l.id)}]
 }))
}
function withCustom(d:Desk):Option[]{
 const ov=d.ext?.models||{}
 const base=options.map(o=>o.info&&ov[o.info.id]?.spec&&!o.listing?{...o,info:{...o.info,spec:{...o.info.spec,...ov[o.info.id].spec}}}:o.info&&ov[o.info.id]?.spec?{...o,info:{...o.info,spec:{...o.info.spec,...ov[o.info.id].spec}}}:o)
 const extra:Option[]=Object.values(ov).filter(m=>!m.base).map(m=>({name:m.label,kind:m.kind,note:"Added by your team",
  info:{id:m.key,make:m.make,model:m.model,kind:m.kind,family:families[m.kind]||"",labelStatus:"custom",inventory:"",spec:m.spec?{...m.spec,url:null,altHeightIn:null,status:"entered",reviewed:""}:undefined} as any}))
 return [...extra,...base]
}
function candidates(d:Desk,q:string,category="",source=""){
 const key=norm(q)
 let rows=[...saved(d),...withCustom(d)].filter(o=>{
  if(category&&category!==o.kind)return false
  if(source==="stock"&&!o.listing&&!o.prior?.stock)return false
  if(source==="ref"&&!o.info?.spec)return false
  if(source==="own"&&!o.prior)return false
  if(!key)return true
  return [o.name,o.listing?.stock,o.city,o.prior?.stock,o.prior?.serial,o.note,families[o.kind]].some(s=>s&&norm(s).includes(key))||
    (key.length>6&&norm(o.name).length>6&&key.includes(norm(o.name))&&!key.includes(norm(o.name)+"xc"))
 })
 if(key){
 const score=(o:Option)=>norm(o.listing?.stock||o.prior?.stock||"")===key||norm(o.prior?.serial||"")===key?6:
 o.info&&[norm(o.name),norm(o.info.model)].includes(key)?o.listing||o.prior?3:4:0
 rows.sort((a,b)=>score(b)-score(a))
 }
 return rows
}
const tag=(o:Option)=> o.prior?[o.note,o.prior.stock,o.prior.serial].filter(Boolean).join(" · "):o.listing?o.listing.stock+" · "+o.city:o.info?.labelStatus==="clarify"?"Confirm model":o.info?.spec?"Reference specs":"Model only"
function SafeSource({href,children}:{href?:string|null;children:string}){
 return href?<a className="eq-source" href={href} target="_blank" rel="noopener noreferrer">{children} <ExternalLink/></a>:null
}
export function Library({d,pick,initial="",preview,send}:{d:Desk;pick:(v:Plan)=>void;initial?:string;preview:()=>void;send?:(cmd:any,msg?:string)=>Promise<boolean>}){
 const [q,Q]=useState(initial),[cat,C]=useState(""),[source,S]=useState(""),[item,I]=useState<Option>()
 const rows=useMemo(()=>candidates(d,q,cat,source),[d,q,cat,source])
 if(item){
  const u=selectOption(item,1),size=sizes(u)
  return <><button className="text" onClick={()=>I(undefined)}>All equipment</button>
   <div className="eq-library-detail"><Thumb u={u} large/><div><small>{families[item.kind]}</small><h2>{u.year} {item.name}</h2><small>{tag(item)}</small></div></div>
   <Specs u={u}/><p>{item.prior?"From a previous request. Check current configuration, location and measurements.":item.info?.spec?.note||"Add stowed measurements from the actual unit. This entry has no confirmed shipping dimensions."}</p>
   {item.city&&<div className="eq-note">Last listed at {item.city}. Confirm the yard before relying on this location.</div>}
   <div className="eq-buttons"><SafeSource href={item.info?.spec?.url}>Manufacturer reference</SafeSource><SafeSource href={item.listing?.url||item.info?.inventory}>Inventory reference</SafeSource></div>
   <button className="primary" onClick={()=>pick(newPlan([item]))}><Plus/> New request with this machine</button>
   {send&&item.info&&<ModelCorrection item={item} d={d} send={send}/>}
   <small>{isFull(size)?"Measurements start unconfirmed. ":""}Saved requests add reusable records to this library.</small></>
 }
 return <>
  <div className="eq-intro"><span><strong>{db.models.length} model labels</strong> · 16 equipment families<small>{db.stockExamples.length} stock examples · {db.models.filter(m=>m.spec).length} manufacturer references · {saved(d).length} saved units</small></span></div>
  <input type="search" aria-label="Search equipment library" placeholder="Search model, stock, serial or city" value={q} onChange={e=>Q(e.target.value)}/>
  <div className="two">
  <select aria-label="Machine family" value={cat} onChange={e=>C(e.target.value)}><option value="">All families</option>{Object.entries(families).map(([id,s])=><option key={id} value={id}>{s}</option>)}</select>
  <select aria-label="Source" value={source} onChange={e=>S(e.target.value)}><option value="">All sources</option><option value="stock">Stock numbers</option><option value="ref">Manufacturer specs</option><option value="own">My saved units</option></select>
  </div>
  <div className="between"><small>{rows.length} matches</small><button className="text" onClick={preview}><Truck/> Try two machines</button></div>
  {send&&<AddModel send={send}/>}
  {!rows.length&&<><p>No match. Add the model and choose an illustration when creating a request.</p><button className="btn" onClick={()=>pick(newPlan([{name:q,kind:"unknown"}]))}>Enter manually</button></>}
  <div className="eq-catalog">{rows.map((o,i)=><button className="eq-catalog-item" key={i} onClick={()=>I(o)}><Thumb u={{model:o.name,kind:o.kind}} large/><strong>{o.name}</strong><small>{families[o.kind]}</small><small className="eq-mark">{tag(o)}</small></button>)}</div>
 </>
}
export function newPlan(items:Option[]):Plan{
 return {code:"3/3",owner:0,urgent:"",border:false,notes:"",units:items.map(i=>selectOption(i,1)),stops:[{city:items[0]?.city||"",ramp:"Unknown"},{city:"",ramp:"Unknown"}]}
}
export function pairPlan(){
 const p=newPlan(["genies65","skyjacksj7135rt"].map(id=>options.find(o=>o.info?.id===id&&!o.listing)!))
 p.stops=[{city:"Guelph, ON",ramp:"On site"},{city:"Ottawa, ON",ramp:"Bring ramps"}]
 p.notes="Illustrative route and reference dimensions. Check the units before quoting."
 return p
}
export function Specs({u}:{u:Unit}){
 const b=sizes(u)
 return <div className="eq-measures">{[["Length",ft(b.length)],["Width",ft(b.width)],["Height",ft(b.height)],["Weight",u.weight?display(u.weight):"—"]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
}
function NumberInput({name,n,max=3600,on,zero=false}:{name:string;n:number;max?:number;on:(v:number)=>void;zero?:boolean}){
 return <label className="field"><span>{name}</span><input type="number" inputMode="decimal" min={0} max={max} step="any" placeholder="Unknown" value={zero?n:n||""} onChange={e=>on(Math.max(0,Number(e.target.value)||0))}/></label>
}
export function MachineEditor({d,p,update}:{d:Desk;p:Plan;update:(patch:Partial<Plan>)=>void}){
 const [q,Q]=useState(""),[browsing,B]=useState(false),[at,A]=useState(0)
 const matches=useMemo(()=>candidates(d,q),[d,q])
 const pick=(o:Option)=>{
  const emptyIndex=p.units.findIndex(u=>!u.model)
  const i=at>=0&&at<p.units.length?at:emptyIndex>=0?emptyIndex:p.units.length
  if(i===10)return
  const u=selectOption(o,p.units[i]?.drop||p.stops.length-1)
  const units=p.units.slice(); units[i]=u
  const stops=p.stops.map((s,j)=>!j&&!s.city&&o.city?{...s,city:o.city}:s)
  update({units,stops});Q("");B(false);A(-1)
 }
 return <div className="eq-editor">
  <div className="between"><h3>Equipment</h3><button type="button" className="text" onClick={()=>{A(p.units.findIndex(u=>!u.model));B(!browsing);Q("")}}><BookOpen/> {browsing?"Close library":"Browse library"}</button></div>
  {p.units.length<10&&<div className="eq-pick">
   <Search/><input id="machineLookup" placeholder="Stock #, model or serial · try LL27-030" aria-label="Find equipment" value={q}
    onFocus={()=>{if(!browsing)A(p.units.findIndex(u=>!u.model)); B(true)}} onChange={e=>{Q(e.target.value);B(true)}}
    onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();if(matches.length===1&&q.trim())pick(matches[0])}if(e.key==="Escape"&&browsing){e.stopPropagation();e.preventDefault();B(false)}}}/>
   {browsing&&<button type="button" className="icon" aria-label="Close suggestions" onClick={()=>{B(false);Q("")}}>×</button>}
  </div>}
  {browsing&&p.units.length<10&&<div className="eq-options">
   <small>{at>=0&&p.units[at]?.model?"Replace unit "+(at+1):"Select a machine"} · {matches.length} matches</small>
   {matches.map((o,i)=><button key={i} type="button" className="eq-option" onClick={()=>pick(o)}><Thumb u={{model:o.name,kind:o.kind}}/><span className="grow"><strong>{o.name}</strong><small>{tag(o)}</small></span><Plus/></button>)}
   {!matches.length&&<button type="button" className="row" onClick={()=>pick({name:q,kind:"unknown"})}><Plus/> Add “{q}” manually</button>}
  </div>}
  {p.units.map((u,i)=>{
   const b=sizes(u);const info=byName(u.model), spec=info?.spec
   const change=(diff:Partial<Unit>,reset=true)=>update({units:p.units.map((x,j)=>i===j?{...x,...diff,...(reset?{confirmed:false}:{})}:x)})
   const key=kindOf(u)
   const useSpec=()=>{if(!spec)return;const size={length:b.length||spec.lengthIn||0,width:b.width||spec.widthIn||0,height:b.height||spec.heightIn||0};change({size,weight:u.weight||spec.weightLb||0,dimensions:isFull(size)?boxText(size):"",evidence:u.evidence||spec.title})}
   return <section className="eq-unit" key={i}>
    <div className="eq-unit-top"><Thumb u={u} large/><div className="grow"><small>Unit {i+1} · {families[key]}</small>
     <input className="eq-model" required maxLength={90} value={u.model} aria-label={"Unit "+(i+1)+" make and model"} placeholder="Enter make and model"
      onChange={e=>{const model=e.target.value;change({model,kind:kindOf({model}),size:{length:0,width:0,height:0},dimensions:"",weight:0,evidence:"",stock:"",serial:"",year:"",options:"",runs:"Unknown",yardPending:false})}}/>
    </div>
    {p.units.length>1&&<button type="button" className="icon" title={"Remove unit "+(i+1)} onClick={()=>update({units:p.units.filter((_,j)=>i!==j)})}><Trash2/></button>}</div>
    {u.model&&<>
    <div className="eq-buttons"><button type="button" className="text" onClick={()=>{A(i);Q("");B(true);document.getElementById("machineLookup")?.scrollIntoView({block:"center"})}} disabled={p.units.length>=10}><Search/> Replace</button>
    <button type="button" className="text" disabled={p.units.length>=10} onClick={()=>update({units:[...p.units,{...u,stock:"",serial:"",confirmed:false,yardPending:false,evidence:"Copied unit · recheck"}]})}><Copy/> Duplicate</button>
    <select aria-label={"Destination for unit "+(i+1)} value={u.drop} onChange={e=>change({drop:+e.target.value},false)}>{p.stops.slice(1).map((s,j)=><option key={j} value={j+1}>Drop {j+1}{s.city?" · "+s.city:""}</option>)}</select></div>
    <div className="eq-facts">
     {(["length","width","height"] as const).map(k=><NumberInput key={k} name={k[0].toUpperCase()+k.slice(1)+" (in)"} n={b[k]} max={k==="length"?3600:1200} on={n=>{const size={...b,[k]:n};change({size,dimensions:isFull(size)?boxText(size):""})}}/>)}
     <NumberInput name="Weight (lb)" n={u.weight} max={999999} on={weight=>change({weight})}/>
    </div>
    <small>{isFull(b)?boxText(b):u.dimensions?"Prior text · "+u.dimensions:"Missing measurements can be saved for review."} · {u.confirmed?"Unit confirmed":u.confirmed===false?"Check actual unit":"Sample entry"}</small>
    {spec&&<div className="eq-note"><span>{spec.note}</span><div className="eq-buttons"><SafeSource href={spec.url}>Manufacturer reference</SafeSource>
      {(((!b.length&&spec.lengthIn)||(!b.width&&spec.widthIn)||(!b.height&&spec.heightIn)||(!u.weight&&spec.weightLb)))&&<button type="button" className="text" onClick={useSpec}>Fill available blanks</button>}</div></div>}
    {u.yardPending&&<label className="check"><input type="checkbox" checked={false} onChange={()=>change({yardPending:false})}/>Confirm pickup yard · {p.stops[0]?.city||"Check location"}</label>}
    <details open={key==="unknown"||undefined}>
     <summary>Stock, serial, configuration and source{u.stock?" · "+u.stock:""}</summary>
     <div className="two">
     <label className="field">Illustration<select value={key} onChange={e=>change({kind:e.target.value})}>{Object.entries(families).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
     <label className="field">Running condition<select value={u.runs||"Unknown"} onChange={e=>change({runs:e.target.value as Unit["runs"]})}><option>Unknown</option><option>Runs</option><option>Non-running</option></select></label>
     {(["stock","year","serial","options"] as const).map(k=><label key={k} className="field">{{stock:"Stock #",year:"Year",serial:"Serial #",options:"Forks, rails or attachments"}[k]}<input maxLength={160} value={u[k]||""} onChange={e=>change({[k]:e.target.value})}/></label>)}
     </div>
    </details>
    <label className="field"><span>Measurement source</span><input placeholder="Yard measurements, plate or serial-specific document" maxLength={160} value={u.evidence||""} onChange={e=>change({evidence:e.target.value})}/></label>
    <label className="check"><input type="checkbox" disabled={!isFull(b)||!u.weight||!u.evidence?.trim()||u.yardPending} checked={u.confirmed===true} onChange={e=>change({confirmed:e.target.checked},false)}/>I checked these shipping measurements against this unit</label>
    </>}
   </section>
  })}
  <button type="button" className="btn" disabled={p.units.length>=10||p.units.some(u=>!u.model)} onClick={()=>{A(-1);B(true);Q("");document.getElementById("machineLookup")?.scrollIntoView({block:"center"})}}><Plus/> Add another machine</button>
 </div>
}
function Wheel({x,y=164,r=14}:{x:number;y?:number;r?:number}){
 return <g transform={"translate("+x+" "+y+")"}><circle r={r} fill="#172535"/><circle r={r-3} stroke="#40556b" fill="none"/><circle r={r*.58} fill="#bcc7d4" stroke="#0e1e2d"/><circle r={r*.36} fill="#617489"/><circle r={r*.16} fill="#dfe7ee"/></g>
}
function Trailer({units,config,compact=false}:{units:Unit[];config:Layout;compact?:boolean}){
 const result=screen(units,config), isStep=config.profile==="Step deck",usable=config.usable
 const x0=140,x=x0+(isStep?636-usable:85),end=x+usable,y=142
 if(result.space===null||!result.valid)return <div className="eq-unscaled"><div>{units.map((u,i)=><Thumb u={u} key={i} large/>)}</div>
 <small>{result.space===null?"Enter each stowed length to draw the layout.":"Enter a usable "+(isStep?"lower deck length below 53 ft.":"length from the carrier.")}</small></div>
 let start=x+config.ends
 const lineEnd=Math.max(end,x+result.space)
 const pts=units.map((u,i)=>{const length=sizes(u).length, left=start;start+=length+config.gap;return {u,left,length}})
 const endOfTrailer=end+(config.profile==="RGN"?82:0)
 const w=Math.max(endOfTrailer+20,lineEnd+20,760)
 const desc=units.map(u=>u.model+" "+inches(sizes(u).length)).join(", ")+". Required "+result.space+" in. Usable "+usable+" in."
 return <svg className={"eq-rig"+(compact?" compact-rig":"")} viewBox={"0 0 "+w+" 209"} role="img" aria-label={config.profile+" illustration. "+desc} xmlns="http://www.w3.org/2000/svg">
  <rect width={w} height={209} fill="#f6f8fb" rx={10}/>
  <path d={"M9 181H"+(w-10)} stroke="#ced8e2" strokeWidth="1.5"/>
  <rect x={27} y={173} width={endOfTrailer-41} height={7} rx={6} fill="#b9c4cf" opacity=".36"/>
  <g stroke="#233448" strokeWidth="2" strokeLinejoin="round">
    <path d="M16 151V132L47 124 62 92 82 86H121L131 96V151Z" fill="#d83a29"/>
    <path d="M50 122 64 95H83V122Z" fill="#b5d3e2"/><path d="M93 92H118V134H93Z" fill="#bd3425"/>
    <path d="M14 146H131V161H14Z" fill="#273c50"/><path d="M43 134H87L113 121H128" stroke="#fff" strokeWidth="5" fill="none"/>
    <path d="M14 134H26V146H14Z" fill="#c5d1d9"/><path d="M74 149H122V163H74Z" fill="#b2bfcc"/>
    <path d={"M105 146H"+(x+6)+"v12H105Z"} fill="#344a5c"/>
    {isStep||config.profile==="RGN"?<path d={"M"+x0+" 116H"+(x-9)+"L"+x+" 142H"+end+"V153H"+(x-11)+"L"+(x-21)+" 127H"+x0+"Z"} fill="#476077"/>:<path d={"M"+x+" 142h"+usable+"v12H"+x+"Z"} fill="#445e76"/>}
    {config.profile==="RGN"&&<rect x={end} y={126} width="82" height="28" fill="#445e76"/>}
  </g>
  <Wheel x={48}/><Wheel x={150}/><Wheel x={181}/><Wheel x={endOfTrailer-23}/><Wheel x={endOfTrailer-54}/>
  {Array.from({length:Math.ceil(usable/30)},(_,i)=><rect key={i} x={x+i*30} y="146" width={Math.min(15,usable-30*i)} height="3" fill={i%2?"#ec4531":"white"}/>)}
  <path d={"M"+x+" 140H"+end} stroke="#849ab2" strokeWidth="3"/>
  {pts.map(({u,left,length},i)=>{
    const {viewBox,graphic}=art(u),c=left+length>end?"#ba331f":"#255985"
    return <g key={i}><rect x={left} y="31" width={length} height={109} fill={c} opacity=".055" rx="4"/>
      <svg x={left} y="36" width={length} height={105} viewBox={viewBox.join(" ")} preserveAspectRatio="xMidYMax meet" dangerouslySetInnerHTML={{__html:graphic}}/>
      <path d={"M"+left+" 27V143M"+(left+length)+" 27V143"} stroke={c} strokeDasharray="3 4" opacity=".55"/>
      <rect x={left} y="138" width={length} height={4} fill={c}/>
      {length>78&&!compact&&<text x={left+length/2} y={21} fontSize={16} fontWeight={650} textAnchor="middle" fill={c}>{ft(length)}</text>}</g>
  })}
  {result.spare!==null&&result.spare<0&&<><rect x={end} y={32} width={-result.spare} height={118} fill="#d53b27" opacity=".16"/><path d={"M"+end+" 27V168"} stroke="#b92818" strokeWidth="2.5" strokeDasharray="4 3"/></>}
  {!compact&&<g fill="#384e62" fontSize="15" fontWeight="600"><path d={"M"+x+" 184v12m0 -6H"+end+"m0 -6v12"} stroke="#778da1" strokeWidth="1.5"/><rect x={x+usable/2-89} y={181} width={178} height={24} fill="#f6f8fb"/><text x={x+usable/2} y="196" textAnchor="middle">{ft(usable)} {isStep?"lower deck":config.profile==="RGN"?"well":"deck"}</text>
  {isStep&&x-x0>=84&&<text x={(x+x0)/2} y="107" textAnchor="middle" fontSize={13}>{ft(x-x0)} excluded</text>}</g>}
 </svg>
}
function spaceText(v:number|null){
 return v===null?"Length pending":v<0?Math.abs(v)+" in short":v===0?"No length left":v+" in left"
}
export function CompactRig({p}:{p:Plan}){
 const c=p.layout||defaultLayout
 const v=screen(p.units,c)
 if(v.space===null || !v.valid || c.split)return null
 return <Trailer config={c} units={groups(p.units,false)[0].map(x=>x.u)} compact/>
}
export function LegDecks({l,legs}:{l:Load;legs:{from:string;to:string;units:number[]}[]}){
 const config=l.layout||defaultLayout
 return <div className="legdecks">{legs.map((g,i)=>{
  const us=g.units.map(k=>l.units[k]).filter(Boolean)
  return <section key={i} className="legdeck"><div className="between"><strong>Leg {i+1} · {g.from} → {g.to}</strong><small>{us.length} of {l.units.length} unit{l.units.length===1?"":"s"} aboard</small></div>
   {us.length?<PlanDrawing p={{...l,units:us}} config={config} mini/>:<small>No units on this leg.</small>}
   {i<legs.length-1&&<small className="handoff">Handoff at {g.to}{l.units.length>1&&legs[i+1].units.length<g.units.length?" · "+(g.units.length-legs[i+1].units.length)+" unit(s) stay here":""}</small>}</section>})}</div>
}
function PlanDrawing({p,config,mini=false}:{p:Plan;config:Layout;mini?:boolean}){
 const a=groups(p.units,config.split)
 return <div className="eq-drawings">{a.map((g,i)=>{
  const us=g.map(k=>k.u),r=screen(us,config)
  const missing=us.some(u=>!isFull(sizes(u)))
  return <section key={i} className="eq-drawing">
   <div className="between"><strong>{a.length>1?"Truck "+(i+1)+" · ":""}{config.profile==="Step deck"?"53 ft step deck":config.profile}</strong><span className={r.blocked?"eq-short":"eq-outcome"}>{spaceText(r.spare)}</span></div>
   <Trailer units={us} config={config}/>
   <div className="eq-captions">{g.map(({u,i})=><div key={i}><strong>{u.model||"Unit "+(i+1)}</strong><small>Drop {u.drop} · {p.stops[u.drop]?.city||"To confirm"}</small></div>)}</div>
   <div className="eq-total"><span>{r.space===null?"Length incomplete":r.space+" in required"}{r.valid?" / "+config.usable+" in usable":""}</span><span>{display(r.actual||0)}</span></div>
   {r.wide&&<div className="eq-note">A machine is wider than the entered deck.</div>}
   {r.heavy&&<div className="eq-note">Recorded weight exceeds the payload.</div>}
   {!mini&&<small>{missing?"Some dimensions are missing. ":""}{new Set(us.map(u=>u.drop)).size>1?"Later drops shown towards the front. ":""}{r.spare!==null&&r.spare<0?"Check another profile or split the load. ":""}Length screening only. Verify axle loading, clearance, access and sequence.</small>}
  </section>
 })}</div>
}
export function PlanPreview({l,open}:{l:Load;open:()=>void}){
 return <div className="eq-section"><div className="between"><h3>Machines &amp; deck</h3><button type="button" className="text" onClick={open}><SlidersHorizontal/> {l.units.length>1?"Compare plans":"Check layout"}</button></div>
  <PlanDrawing p={l} config={l.layout||defaultLayout} mini/>
  <small>{l.layout?"Planning profile":"Example profile"} · {l.units.length} unit{l.units.length===1?"":"s"} · Carrier confirmation required</small></div>
}
export function DeckTool({p,update,change}:{p:Plan|Load;update?:(x:Partial<Plan>)=>void;change?:Change}){
 const [trial,T]=useState(false),[settings,S]=useState<Layout>(p.layout||defaultLayout),[newHolland,H]=useState(false)
 const edited=update?p.layout||defaultLayout:settings
 const config=trial?settings:edited
 const revise=(patch:Partial<Layout>)=>{
  const next={...config,...patch}
  if(update&&!trial)update({layout:next});else S(next)
 }
 const load="id" in p?p:undefined
 const early=load&&["Sourcing","Quote sent"].includes(load.stage)
 const example=load?.id===1048&&load.units.length===2&&load.units[0].model==="JLG G10-55A"&&!sizes(load.units[0]).length
 const plan=trial?pairPlan():newHolland&&example?{...p,units:p.units.map((u,i)=>i?u:{...u,size:{length:244,width:101,height:101}})}:p
 const changed=JSON.stringify(p.layout||defaultLayout)!==JSON.stringify(config)
 const [approved,ack]=useState(false)
 return <div className="eq-section">
  <div className="between"><h3>{trial?"Example · S-65 + SJ7135RT":"Trailer comparison"}</h3>
   {!update&&<button className="text" type="button" onClick={()=>{T(!trial);S(!trial?defaultLayout:p.layout||defaultLayout);H(false);ack(false)}}>{trial?"Back to request":"Try two-machine example"}</button>}</div>
  {trial&&<div className="eq-note">Reference lengths only. This example is separate from the selected request.</div>}
  {example&&!trial&&<div className="eq-note">{newHolland?"Testing 20′4″ for the telehandler only. This assumption is unsaved.":"The telehandler length is missing."} Reported weights conflict. Confirm both units.
  <button className="text" type="button" onClick={()=>H(!newHolland)}>{newHolland?"Remove assumption":"Test 20′4″ length"}</button></div>}
  <div className="eq-controls">
   <select aria-label="Trailer type" value={config.profile} onChange={e=>{const v=e.target.value as Layout["profile"];revise({profile:v,usable:v==="Step deck"?516:0,width:0,payload:0})}}><option value="Step deck">53 ft step deck</option><option>RGN</option><option>Landoll</option></select>
   {config.profile==="Step deck"&&<div className="eq-toggle">{[516,504].map((n)=><button key={n} type="button" aria-pressed={config.usable===n} onClick={()=>revise({usable:n})}>{n/12} ft</button>)}</div>}
   {plan.units.length>1&&<div className="eq-toggle">{["Together","Split trucks"].map((label,i)=><button key={i} type="button" aria-pressed={config.split===!!i} onClick={()=>revise({split:!!i})}>{label}</button>)}</div>}
  </div>
  <PlanDrawing p={plan} config={config}/>
  <div className="eq-facts deck-controls">
   <NumberInput name={config.profile==="Step deck"?"Lower deck (in)":config.profile==="RGN"?"Usable well (in)":"Usable deck (in)"} n={config.usable} max={config.profile==="Step deck"?635.99:1800} on={usable=>revise({usable})}/>
   <NumberInput name="Gap (in)" n={config.gap} max={240} zero on={gap=>revise({gap})}/>
   <NumberInput name="Each end (in)" n={config.ends} max={240} zero on={ends=>revise({ends})}/>
  </div>
  <details className="eq-limits"><summary>Trailer limits and planning assumptions</summary><div className="two">
   <NumberInput name="Usable width (in)" n={config.width} max={500} on={width=>revise({width})}/>
   <NumberInput name="Payload (lb)" n={config.payload} max={999999} on={payload=>revise({payload})}/></div>
   <small>The two lower-deck options are illustrative. Enter the carrier’s actual usable space, excluding the transition and ramps. The upper deck is excluded. Drawings scale the footprint along the deck only. The split comparison uses the same profile for each truck. Verify attachments, ramp ratings, approach angles, loaded height, routing, securement and unload order with the carrier.</small></details>
  {early&&change&&!trial&&changed&&<>{(!!load.quote||!!load.offers.length)&&<label className="check"><input type="checkbox" checked={approved} onChange={e=>ack(e.target.checked)}/>I understand that saving retires prior pricing.</label>}
   <div className="eq-buttons"><button type="button" className="primary" disabled={!!(load.quote||load.offers.length)&&!approved||!screen(p.units,config).valid} onClick={async()=>{await change({type:"save",id:load.id,plan:{...load,layout:config}},"Planning profile saved");ack(false)}}>Save trailer plan</button>
   <button type="button" className="btn" onClick={()=>{S(load.layout||defaultLayout);ack(false)}}><RotateCcw/> Reset</button></div></>}
  {(!early||trial)&&!update&&<small>Comparison only · Confirmed requests stay unchanged.</small>}
 </div>
}
export function DetailEquipment({l,change,edit,d}:{l:Load;change:Change;edit:()=>void;d?:Desk}){
 return <>
  <DeckTool p={l} change={change}/>
  <div className="between"><h3>Equipment · {l.units.length}</h3>{["Sourcing","Quote sent"].includes(l.stage)&&<button className="text" onClick={edit}><Pencil/> Edit machines</button>}</div>
  {l.units.map((u,i)=>{
    const info=byName(u.model)
    return <div className="eq-unit" key={i}><div className="eq-unit-top"><Thumb u={u} large/><div><small>Unit {i+1} · {families[kindOf(u)]} · Drop {u.drop}</small><h3>{u.year} {u.model}</h3><small>{[u.stock,u.serial,u.options,u.runs].filter(Boolean).join(" · ")}</small></div></div>
    <Specs u={u}/><small>{u.confirmed?"Unit checked":u.confirmed===false?"Confirm actual unit":"Illustrative entry"} · {u.evidence||"Source pending"}</small>
    {info?.spec&&<details><summary>Manufacturer reference</summary><p>{info.spec.note}</p>
      <Specs u={selectOption({info,name:u.model,kind:info.kind},1)}/><SafeSource href={info.spec.url}>{info.spec.title}</SafeSource></details>}
    {d&&<UnitHistory l={l} d={d} i={i} id={info?.id}/>}
    </div>})}
 </>
}
/* What changed about one unit's measurements, and whether the fit was checked after it. */
function UnitHistory({l,d,i,id}:{l:Load;d:Desk;i:number;id?:string}){
 const x=d.ext, revs=(x?.revisions||[]).filter(r=>r.request===l.id).sort((a,b)=>a.rev-b.rev), last=revs[revs.length-1]
 const rows:{t:number;text:string;stale?:boolean}[]=[]
 for(const c of (id&&x?.models?.[id]?.corrections)||[]) rows.push({t:c.t,text:c.field+" "+(c.old||"blank")+" → "+c.next+" · "+c.reason+" · "+who(c.by),stale:!!last&&c.t>last.t})
 for(let k=1;k<revs.length;k++){const a=revs[k-1].snap?.units[i],b=revs[k].snap?.units[i]; if(!a||!b) continue
  const ch:string[]=[]; if(a.model!==b.model) ch.push("machine "+a.model+" → "+b.model); if(a.weight!==b.weight) ch.push("weight "+a.weight+" → "+b.weight); if(JSON.stringify(a.size)!==JSON.stringify(b.size)) ch.push("size changed"); if(a.drop!==b.drop) ch.push("drop "+a.drop+" → "+b.drop)
  if(ch.length) rows.push({t:revs[k].t,text:"Plan revision "+revs[k].rev+" · "+ch.join(", ")})}
 rows.sort((a,b)=>b.t-a.t)
 return <details><summary>Measurement history{rows.length?" · "+rows.length:""}</summary>
  {!rows.length&&<small>No corrections or plan changes for this unit yet. Use the equipment library to correct a measurement with a reason.</small>}
  {rows.map((r,k)=><div key={k} className="row static"><span><strong>{r.text}</strong><small>{fmtTime(r.t)}</small></span>{r.stale&&<b className="pill Uncertain">Recheck the fit</b>}</div>)}
 </details>
}
export function ServicePanel({l,change,files}:{l:Load;change:Change;files:boolean}){
 const s=serviceFor(l), enabled=active(l)
 const [field,F]=useState(""),[carrier,C]=useState(false)
 if(files){
 const n=s.photos.filter(p=>p==="Approved").length
 return <>
  <div className="between"><h3>Pickup photos · {n}/{l.units.length} reviewed</h3>
   <div className="eq-toggle"><button aria-pressed={carrier} onClick={()=>C(true)}>Carrier task</button><button aria-pressed={!carrier} onClick={()=>C(false)}>Matrix review</button></div></div>
  <small>Practice only. This simulates photo receipts and review without uploading or sending files.</small>
  {l.units.map((u,i)=>{
   const p=s.photos[i]||"Missing"
   return <div key={i} className="eq-unit"><div className="eq-unit-top"><Thumb u={u} large/><div className="grow"><strong>{i+1} · {u.model}</strong><small>{u.stock||"Check stock"} · {u.serial||"Check serial"} · Drop {u.drop}</small></div><strong>{p}</strong></div>
   <small>{carrier?"Photograph the ID plate, condition, attachments, damage and loaded machine while parked.":"Verify the machine, serial, condition and blind-shipment copy before approval."}</small>
   {enabled&&<div className="eq-buttons">{carrier?<button className="btn" onClick={()=>change({type:"photo",id:l.id,index:i,state:"Submitted"},"Sample receipt recorded")}><Camera/>{p==="Missing"||p==="Retake"?"Add sample photos":"Replace sample photos"}</button>:
   p==="Submitted"?<><button className="btn" onClick={()=>change({type:"photo",id:l.id,index:i,state:"Approved"})}><Check/> Approve set</button>
   <button className="text" onClick={()=>change({type:"photo",id:l.id,index:i,state:"Retake"})}>Request retake</button></>:p!=="Approved"?<button className="text" onClick={()=>C(true)}>Open carrier task</button>:null}</div>}
   </div>
  })}
  {!carrier&&<><button className="primary" disabled={!enabled||s.packet||n!==l.units.length} onClick={()=>change({type:"packet",id:l.id},"Sample delivery recorded")}><Mail/>{s.packet?"Client lead packet simulated":"Simulate delivery to Client lead"}</button>
  <small>One approved set per unit. Replacing an approved set reopens review.</small>
  <h3>Load documents</h3>
  {["Freight agreement","Signed BOL","Proof of delivery",...(l.border?["Stamped border documents","Commercial invoice","Certificate of origin","ID plate and customs packet"]:[]),"Carrier invoice"].map(k=><div key={k} className="row"><FileCheck2/><div className="grow">{k}</div><small>{l.done.includes(k)?"Checked":k==="Carrier invoice"?"Matrix only":["Signed BOL","Proof of delivery","Stamped border documents"].includes(k)?"Verify in Overview":"Check applicability"}</small></div>)}</>}
 </>
 }
 return <>
 <h3>Site calls · {s.calls.length}/{l.stops.length*2}</h3>
 <small>Record dispatch and driver calls independently before each arrival.</small>
 {l.stops.map((stop,i)=><section key={i} className="eq-unit"><div className="eq-unit-top"><MapPin/><strong>{i?"Drop "+i:"Pickup"} · {stop.city}</strong></div>
 <div className="eq-buttons">{l.units.filter(u=>!i||u.drop===i).map((u,k)=><span key={k} className="eq-callunit"><Thumb u={u}/>{u.model}</span>)}</div>
 <div className="two">{(["Dispatch","Driver"] as const).map(party=><label key={party} className="check"><input type="checkbox" disabled={!enabled} checked={s.calls.includes(i+"-"+party)} onChange={()=>change({type:"sitecall",id:l.id,index:i,party})}/>{party} confirmed</label>)}</div></section>)}
 <h3>Carrier check-in</h3>
 <p>Confirm location, next ETA with time zone, delays and the next update.</p>
 {s.response&&<div className="inset">{s.response}<small>Reply logged · reminder stopped</small></div>}
 <textarea aria-label="Carrier reply" placeholder="Enter a practice reply" maxLength={1000} value={field} onChange={e=>F(e.target.value)}/>
 <div className="eq-buttons"><button className="btn" disabled={!enabled||!!s.response||s.reminded} onClick={()=>change({type:"remind",id:l.id})}>{s.reminded?"Reminder simulated":"Simulate reminder"}</button><button className="primary" disabled={!enabled||!field.trim()} onClick={async()=>{if(await change({type:"reply",id:l.id,text:field}))F("")}}>Log reply</button></div></>
}
export function IntegrationPanel({d,change}:{d:Desk;change:Change}){
 const [rules,R]=useState<MailRules>(mailFor(d)),[test,T]=useState("Allowed new request"),[id,I]=useState(d.loads.find(active)?.id),[rep,P]=useState(0),[name,N]=useState<string>()
 const l=d.loads.find(l=>l.id===id),s=l?serviceFor(l):undefined
 const current=s?.rep||1, next=rep||current, from=name??s?.requester??"Client lead"
 const results:Record<string,string>={"Allowed new request":"Create one request draft","Reply on existing thread":"Update matched request","Unknown sender":"Hold for sender review","Different stock":"Hold for equipment review","Duplicate receipt":"Ignore duplicate"}
 return <>
 <p>Practice rules only. No live mailbox, provider or outbound email.</p>
 {(["inbox","internal","intro"] as const).map(k=><label key={k} className="check"><input type="checkbox" checked={rules[k]} onChange={()=>R({...rules,[k]:!rules[k]})}/>{{inbox:"Process allowed request senders",internal:"Notify the assigned Matrix operator",intro:"Introduce a changed Matrix contact to Lyon"}[k]}</label>)}
 <button className="btn" onClick={()=>change({type:"rules",rules},"Practice rules saved")}>Save rules</button>
 <label className="field">Test incoming message<select value={test} onChange={e=>T(e.target.value)}>{Object.keys(results).map(label=><option key={label}>{label}</option>)}</select></label>
 <div className="inset">Dry run · {rules.inbox?results[test]:"Intake paused"}</div>
 <h3>People and assignment</h3>
 <select aria-label="Practice request" value={id} onChange={e=>{I(+e.target.value);P(0);N(undefined)}}>{d.loads.filter(active).map(r=><option value={r.id} key={r.id}>{ref(r.id)} · {r.units[0].model}</option>)}</select>
 {l&&<>
 <div className="two"><label className="field">Lyon requester<input value={from} maxLength={90} onChange={e=>N(e.target.value)}/></label>
 <label className="field">Matrix client contact<select value={next} onChange={e=>P(+e.target.value)}>{[1,2].map(n=><option key={n} value={n}>{names[n]}</option>)}</select></label></div>
 <div className="inset">Internal owner · {names[l.owner]}<small>{rules.internal&&l.owner?"Notice on assignment":"No internal email"} · Owner changes stay internal</small>
 <p>{rules.intro&&next!==current?"Preview introduction of "+names[next]+" to "+from:"No customer introduction"}</p>
 <small>Approved pickup evidence stays addressed to Client lead.</small></div>
 <button className="primary" disabled={!from.trim()} onClick={()=>change({type:"rep",id:l.id,rep:next,requester:from},"People updated · no email sent")}>Save request contacts</button></>}
 </>
}


export function PairExample({choose}:{choose:(p:Plan)=>void}){
 const [p,set]=useState<Plan>(()=>pairPlan())
 return <>
  <DeckTool p={p} update={v=>set({...p,...v})}/>
  <small>Genie S-65 and Skyjack SJ7135RT · Example route and reference dimensions. Actual shipping weights and configuration require review.</small>
  <button className="primary" onClick={()=>choose(p)}><Plus/> Use in new request</button>
 </>
}

function AddModel({send}:{send:(cmd:any,msg?:string)=>Promise<boolean>}){
 const [on,setOn]=useState(false),[f,F]=useState({make:"",model:"",kind:"unknown",length:"",width:"",height:"",weight:"",source:""})
 const set=(k:string)=>(e:any)=>F({...f,[k]:e.target.value})
 if(!on)return <button className="text" onClick={()=>setOn(true)}><Plus/> Add a model that is missing</button>
 return <div className="inset"><strong>Add a model</strong><small>Leave measurements blank if you do not have a source. They are never filled in for you.</small>
  <div className="two"><label className="field">Make<input value={f.make} onChange={set("make")}/></label><label className="field">Model<input value={f.model} onChange={set("model")}/></label></div>
  <label className="field">Family<select value={f.kind} onChange={set("kind")}>{Object.entries(families).map(([id,s])=><option key={id} value={id}>{s}</option>)}</select></label>
  <div className="two"><label className="field">Length (in)<input inputMode="decimal" value={f.length} onChange={set("length")}/></label><label className="field">Width (in)<input inputMode="decimal" value={f.width} onChange={set("width")}/></label>
  <label className="field">Height (in)<input inputMode="decimal" value={f.height} onChange={set("height")}/></label><label className="field">Weight (lb)<input inputMode="decimal" value={f.weight} onChange={set("weight")}/></label></div>
  <label className="field">Source of measurements<input value={f.source} placeholder="Spec sheet, tape measure at yard…" onChange={set("source")}/></label>
  <div className="eq-buttons"><button className="primary" onClick={async()=>{if(await send({type:"equip.model",...f},"auto")){setOn(false);F({make:"",model:"",kind:"unknown",length:"",width:"",height:"",weight:"",source:""})}}}>Add to library</button><button className="text" onClick={()=>setOn(false)}>Cancel</button></div></div>
}
function ModelCorrection({item,d,send}:{item:Option;d:Desk;send:(cmd:any,msg?:string)=>Promise<boolean>}){
 const [field,setField]=useState("length"),[value,setValue]=useState(""),[reason,setReason]=useState("")
 const m=item.info&&d.ext?.models?.[item.info.id]
 return <details className="eq-note"><summary>Correct a measurement{m?.corrections.length?" · "+m.corrections.length+" correction(s)":""}</summary>
  <div className="two"><label className="field">Measurement<select value={field} onChange={e=>setField(e.target.value)}><option value="length">Length (in)</option><option value="width">Width (in)</option><option value="height">Height (in)</option><option value="weight">Weight (lb)</option></select></label>
  <label className="field">New value<input inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)}/></label></div>
  <label className="field">Reason and source<input value={reason} placeholder="Measured on the unit at the yard…" onChange={e=>setReason(e.target.value)}/></label>
  <button className="btn" onClick={()=>send({type:"equip.correct",key:item.info!.id,label:item.name,field,value:+value,reason,current:{lengthIn:item.info!.spec?.lengthIn,widthIn:item.info!.spec?.widthIn,heightIn:item.info!.spec?.heightIn,weightLb:item.info!.spec?.weightLb}},"auto")}>Save correction</button>
  {m?.corrections.map((c,i)=><small key={i}>{c.field}: {c.old||"blank"} → {c.next} · {c.reason}</small>)}</details>
}
