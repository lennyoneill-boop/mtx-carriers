export type Boxes = { length: number; width: number; height: number }
export type Sized = { dimensions:string; size?:Boxes; weight:number; drop:number }
export const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,"")
export const positive=(n:number)=>Number.isFinite(n)&&n>0
export const rounded=(n:number)=>Number(n.toFixed(2))
export const ft=(n:number)=>!positive(n)?"—":(n>=12?Math.floor(n/12)+"′":"")+(rounded(n%12)>0?rounded(n%12)+"″":"")
export const boxText=(s:Boxes)=>[s.length,s.width,s.height].map(ft).join(" × ")
export const isFull=(s:Boxes)=>[s.length,s.width,s.height].every(positive)
function parseDimension(text:string){
  const match=text.trim().match(/^(\d+(?:\.\d+)?)\s*(ft|feet|['′])(?:\s*(\d+(?:\.\d+)?)\s*(?:"|″|in)?)?$/i)
  if(match && +(match[3]||0)<12) return rounded(+match[1]*12+ +(match[3]||0))
  const inch=text.trim().match(/^(\d+(?:\.\d+)?)\s*(?:"|″|in|inches)$/i)
  return inch?+inch[1]:0
}
export function sizes(u:{dimensions:string;size?:Boxes}): Boxes{
  if(u.size)return u.size
  const parts=u.dimensions.split(/\s*[x×]\s*/i)
  const a=parts.length===3?parts.map(parseDimension):[]
  return {length:a[0]||0,width:a[1]||0,height:a[2]||0}
}
export const defaultLayout={profile:"Step deck" as "Step deck"|"RGN"|"Landoll", usable:516, gap:12,ends:0, width:0,payload:0,split:false}
export type Layout = typeof defaultLayout
export function screen(units:Sized[],deck:Layout){
  const known=units.length>0&&units.every(u=>positive(sizes(u).length))
  const actual=units.length&&units.every(u=>positive(u.weight))?units.reduce((sum,u)=>sum+u.weight,0):null
  const space=known?rounded(units.reduce((sum,u)=>sum+sizes(u).length,0)+Math.max(0,units.length-1)*deck.gap+2*deck.ends):null
  const valid=positive(deck.usable)&&(deck.profile!=="Step deck"||deck.usable<636)
  const spare=space!==null&&valid?rounded(deck.usable-space):null
  const wide=deck.width>0&&units.some(u=>sizes(u).width>deck.width)
  const heavy=deck.payload>0&&actual!==null&&actual>deck.payload
  return {space,spare,actual,wide,heavy,valid,blocked:wide||heavy||(spare!==null&&spare<0)}
}
export function groups<T extends Sized>(units:T[],split:boolean){
 const pairs=units.map((u,i)=>({u,i}))
 return split?pairs.map(p=>[p]):[pairs.sort((a,b)=>b.u.drop-a.u.drop)]
}
