import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {apply,sample,completePlan,serviceFor,mailFor,requiresRamps} from "../src/lib/desk.ts"
import {ft,sizes,boxText,screen,groups,defaultLayout} from "../src/lib/measure.ts"
import {drawing} from "../src/lib/drawings.mjs"
const data=JSON.parse(readFileSync(new URL("../src/lib/models.json",import.meta.url)))
const t=Date.UTC(2026,11,16), d=sample(t)
const shape={model:"Genie GTH-5519",stock:"LL27-030",year:"2019",kind:"tele",size:{length:147,width:71,height:78},dimensions:"12′3″ × 5′11″ × 6′6″",weight:10360,drop:1,evidence:"Reference",confirmed:false}
const plan={code:"3/3",owner:1,urgent:"",border:false,stops:[{city:"Brampton, ON",ramp:"On site"},{city:"Ottawa, ON",ramp:"Bring ramps"}],units:[shape],notes:""}
const fresh=apply(d,{type:"save",plan},t)
const ask=(cmd,desk=fresh)=>apply(desk,{id:1050,...cmd},t)
test("seed consists of scoped model records and two stocks",()=>{
 assert.equal(data.models.length,84);assert.equal(new Set(data.models.map(m=>m.id)).size,84)
 assert.equal(data.models.filter(m=>m.spec).length,9);assert.equal(data.stockExamples.length,2)
 for(const m of data.models){assert.ok(data.families[m.kind]);assert.ok(!("boardCards" in m));if(m.spec)assert.equal(m.spec.status,"reference_only")}
})
test("equipment art includes 16 families and a labelled fallback",()=>{
 const rows=Object.keys(data.families).map(k=>drawing(k,"JLG"))
 assert.equal(new Set(rows.map(r=>r.graphic)).size,17)
 assert.ok(rows.every(r=>r.viewBox.length===4&&!r.graphic.includes("undefined")))
})
test("original units round-trip in inches, including fractional heights",()=>{
 assert.deepEqual(sizes(d.loads[0].units[0]),{length:291,width:90,height:98})
 const size={length:374,width:71,height:112.5}
 assert.deepEqual(sizes({dimensions:boxText(size)}),size)
 assert.equal(ft(0),"—")
})
test("a range and dimensionless numbers are not treated as a known footprint",()=>{
 for(const dimensions of ["20′–20′4″ × 8′ × 8′","20 x 5 x 7","pending",""]){
  assert.equal(sizes({dimensions}).length,0)
 }
})
const unit=(length,drop=1)=>({...shape,size:{...shape.size,length},drop})
const pair=[unit(374),unit(127)]
test("43 ft, 42 ft and end allowance comparison",()=>{
 const a=screen(pair,defaultLayout)
 assert.equal(a.space,513);assert.equal(a.spare,3)
 assert.equal(screen(pair,{...defaultLayout,usable:504}).spare,-9)
 assert.equal(screen(pair,{...defaultLayout,ends:2}).spare,-1)
})
test("partial measurements never supply combined weight or an invented length",()=>{
 const a=screen([unit(374),{...unit(0),weight:0}],defaultLayout)
 assert.equal(a.actual,null);assert.equal(a.space,null);assert.equal(a.spare,null)
})
test("expired trailer space assumptions cannot use a whole 53 feet",()=>{
 assert.equal(screen(pair,{...defaultLayout,usable:636}).valid,false)
 assert.throws(()=>ask({type:"save",plan:{...plan,layout:{...defaultLayout,usable:636}}}),/shorter/)
})
test("over-width and payload cases remain separate from longitudinal check",()=>{
 const a=screen(pair,{...defaultLayout,payload:10000,width:66})
 assert.equal(a.spare,3);assert.equal(a.wide,true);assert.equal(a.heavy,true)
})
test("two different drops are ordered without mutating the record",()=>{
 const a=[unit(291,1),unit(244,2)]
 assert.equal(groups(a,false)[0][0].i,1);assert.equal(a[0].drop,1)
 assert.equal(groups(a,true).length,2);assert.equal(screen(a,{...defaultLayout,gap:0}).spare,-19)
})
test("new units persist stock, reference dimensions and unverified status",()=>{
 const a=fresh.loads[0]
 assert.equal(a.id,1050);assert.equal(a.units[0].stock,"LL27-030")
 assert.equal(completePlan(a),false)
 assert.equal(completePlan({...a,units:[{...shape,confirmed:true}]}),true)
 assert.throws(()=>ask({type:"save",plan:{...plan,units:[{...shape,confirmed:true,yardPending:true}]}}),/Confirm/)
})
test("a changed trailer plan retires the old buy and sell",()=>{
 const a=d.loads.find(r=>r.id===1046)
 assert.ok(a.quote)
 const b=ask({type:"save",id:a.id,plan:{...a,layout:defaultLayout}},d).loads.find(r=>r.id===a.id)
 assert.equal(b.quote,undefined);assert.deepEqual(b.offers,[]);assert.equal(b.layout.usable,516)
})
test("a replacement picture invalidates simulated delivery",()=>{
 assert.throws(()=>ask({type:"packet"}),/each unit/)
 const a=ask({type:"photo",state:"Submitted",index:0})
 const b=ask({type:"photo",state:"Approved",index:0},a)
 const c=ask({type:"packet"},b)
 assert.equal(serviceFor(c.loads[0]).packet,true)
 const e=ask({type:"photo",state:"Submitted",index:0},c)
 assert.equal(serviceFor(e.loads[0]).packet,false)
 assert.throws(()=>ask({type:"packet"},e),/each unit/)
})
test("truck-supplied ramps are independent of site ramps",()=>{
 assert.equal(requiresRamps({...plan,stops:[{city:"A",ramp:"On site",truckRamps:"Required"}]}),true)
})
test("each stop requires independent calls and a reply stops later reminders",()=>{
 let a=fresh
 for(const index of [0,1])for(const party of ["Driver","Dispatch"])a=ask({type:"sitecall",party,index},a)
 assert.equal(serviceFor(a.loads[0]).calls.length,4)
 const b=ask({type:"reply",text:"ETA 13:00 ET"},a)
 assert.throws(()=>ask({type:"remind"},b),/already/)
})
test("sample ownership and client contact stay independent",()=>{
 const a=ask({type:"rep",rep:1,requester:"Logistics"})
 const b=ask({type:"assign",owner:2},a)
 assert.equal(b.loads[0].owner,2);assert.equal(serviceFor(b.loads[0]).rep,1)
 assert.equal(mailFor(b).intro,false)
})
