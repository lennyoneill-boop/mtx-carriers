// Original MTX equipment-family diagrams. The drawing is a symbol, never a dimensional survey.
const ink="#1b3043", deep="#112333", steel="#688396", skin="#a8c0cc", glass="#bce5e9", white="#f4fbfb";
const path=(d,f=ink,s=ink,sw=2)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"/>';
const line=(d,c=ink,w=2)=>path(d,'none',c,w);
const box=(x,y,w,h,c,r=2,s=ink,sw=1.8)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'" stroke="'+s+'" stroke-width="'+sw+'"/>';
const dot=(x,y,r,c,s=ink,w=1.5)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" stroke="'+s+'" stroke-width="'+w+'"/>';
const group=(s,t)=>'<g transform="'+t+'">'+s+'</g>';
const wheel=(x,r=19,y=124-r)=>group(
 dot(0,0,r,deep,deep)+dot(0,0,r*.82,'#32485a','#536779',1.3)+dot(0,0,r*.56,skin,deep,2)+dot(0,0,r*.34,steel,white,.8)+dot(0,0,r*.14,ink)
 +Array.from({length:8},(_,i)=>group(line('M-1 '+(-r+.5)+'l3 2','#536779',1)+dot(0,r*.445,.85,deep,deep,.25),'rotate('+i*45+')')).join(''),'translate('+x+' '+y+')');
const vent=(x,y,n=5)=>Array.from({length:n},(_,i)=>line('M'+(x+4*i)+' '+y+'l-2 9',ink,2)).join('');
const window=(x,y,scale=1)=>group(path('M0 45L3 0 38 0 51 45Z',ink)+path('M5 5H24V34H3Z',glass,steel,1)+path('M28 5H35L44 34H28Z',glass,steel,1)+path('M6 6H19L4 23Z',white,'none')+box(0,-4,41,5,ink)+box(8,-10,6,6,'#ffb109')+line('M24 28h-7',steel,2),'translate('+x+' '+y+') scale('+scale+')');
const bucket=(x,y,c)=>group(path('M0 0L11 5 22 30 53 38 49 42H5L-3 34Z',c)+path('M5 24L21 32 37 37H8Z',steel)+line('M10 35h26',ink,2),'translate('+x+' '+y+')');
const basket=(x,y,c,scale=1)=>group(box(0,0,48,33,'none',1,c,3)+line('M0 14H48M15 0V33M35 0V33',c,2.4)+box(-2,28,52,7,c)+box(0,2,10,5,ink)+line('M4 30h40',white,1),'translate('+x+' '+y+') scale('+scale+')');
const stripe=(x,y,w)=>box(x,y,w,5,white,0,'none')+box(x,y,w*.35,5,'#fbb52b',0,'none');
const track=(x,y,w)=>group(box(0,0,w,32,deep,16)+box(4,4,w-8,24,steel,12)+Array.from({length:5},(_,i)=>dot(15+i*(w-30)/4,16,9,ink)+dot(15+i*(w-30)/4,16,4,skin)).join('')+line('M12 4h'+(w-24),skin,1),'translate('+x+' '+y+')');
const hydraulic=(x,y,w,h,c)=>line('M'+x+' '+y+'l'+w+' '+h,ink,8)+line('M'+x+' '+y+'l'+w+' '+h,skin,4)+line('M'+x+' '+y+'l'+w*.62+' '+h*.62,c,6);
const palettes={Genie:'#1686d0',Skyjack:'#e34e32',JLG:'#f67a32',CAT:'#ffbc20',JCB:'#ffb91e',Bobcat:'#e6ecec',SkyTrak:'#f7802a',Manitou:'#e34942',Volvo:'#f2b030',Generac:'#ff9031'};
export function drawing(kind,make=''){
 const c=palettes[make]||({stick:'#1686d0',art:'#0ca891',tele:'#f39525',scissor:'#e34e32',tow:'#248cd1',crane:'#f7bd32',pickup:'#368bd4',semi:'#297ac5',mast:'#218acb',yard:'#eff7f8',track:'#f8ac31'}[kind]||'#f8af23');
 let graphic='',left=0,top=0,width=300;
 const viewport=(x,t,w)=>{left=x;top=t;width=w};
 if(kind==='tele'){
  viewport(8,12,285);
  graphic=path('M18 75L23 57 85 56 103 64 177 62 229 75 229 101 19 102Z',c)+box(22,91,205,14,ink)+vent(36,65,7)+
  path('M27 64L30 39 56 36 202 49 237 59 233 72 67 58 57 66Z',c)+line('M51 40L176 51',white,2.1)+
  box(37,45,30,9,ink)+hydraulic(60,80,98,-24,c)+window(94,27,1.15)+path('M91 67H159L171 76 152 99H99Z',c)+stripe(105,73,29)+
  line('M90 93h33m-28 6h29',steel,3)+path('M201 52L232 56 244 78 239 85 227 68 199 64Z',steel)+line('M244 64v51h43',deep,4)+line('M234 89h9M238 78h7',ink,4)+
  path('M26 93L37 76 75 72 94 92H84L75 84H41L36 93Z',c)+path('M163 88L180 73 212 74 229 93H219L208 83H180L174 92Z',c)+wheel(58,24)+wheel(195,24)+dot(230,64,4,skin)
 }else if(kind==='stick'||kind==='art'){
  viewport(3,kind==='art'?28:38,294);
  graphic=box(34,86,102,20,ink)+box(53,80,58,11,steel)+path('M12 54H72L103 65 112 81H14L8 73Z',c)+box(14,58,30,16,deep)+vent(51,61)+stripe(22,62,19)+
  (kind==='art'?line('M39 72L143 47 71 40',ink,15)+line('M39 72L143 47 71 40',c,10)+hydraulic(53,76,79,-25,c)+dot(143,47,6,skin)+line('M71 40L221 62',ink,15)+line('M71 40L221 62',c,11)+dot(71,40,6,skin)+line('M90 40l100 15',white,1.4):
  hydraulic(92,75,79,-19,c)+path('M51 44H154L222 52 221 64 54 59Z',c)+line('M61 48L142 48 210 55',white,2)+line('M158 48v12m43-8v10',ink,3)+dot(64,53,5,skin))+
  line('M218 57l28 32 13 1',ink,9)+line('M218 57l28 32',c,5)+basket(245,58,c,.99)+dot(218,57,4,skin)+wheel(54,19)+wheel(119,19)
 }else if(kind==='scissor'){
  viewport(76,0,148);
  graphic=box(85,81,130,31,c,5)+box(95,76,108,7,ink)+box(125,86,49,24,c)+line('M134 92h31m-31 5h31m-31 5h31',ink,1.5)+vent(185,85,4)+
  [0,1,2].map(i=>group(line('M98 0L203 14M98 14L203 0',ink,6)+line('M98 0L203 14M98 14L203 0',skin,3.2)+dot(150,7,2.9,c),'translate(0 '+(35+i*14)+')')).join('')+
  box(81,28,138,9,c)+box(84,4,132,24,'none',2,c,3)+line('M84 16H216M108 4V27M147 4V27M185 4V27',c,2.5)+box(194,7,14,6,ink)+wheel(108,14)+wheel(193,14)
 }else if(kind==='mast'){
  viewport(105,0,89);
  graphic=box(114,87,73,28,c,6)+box(121,5,14,86,ink)+box(125,5,5,85,skin)+line('M135 17h8v69',steel,4)+basket(139,41,c,.95)+box(135,74,50,12,c)+vent(147,94)+wheel(128,10)+wheel(174,10)
 }else if(kind==='tow'){
  viewport(7,21,279);
  graphic=line('M14 113L156 97H215L247 117',ink,6)+box(10,108,20,8,steel)+box(139,73,63,27,c)+line('M140 90L214 50 70 72 209 35 240 59',ink,11)+line('M140 90L214 50 70 72 209 35 240 59',c,7)+[dot(214,50,5,skin),dot(70,72,6,skin),dot(209,35,6,skin)].join('')+basket(233,59,c,.98)+box(221,89,57,7,steel)+wheel(157,19)+line('M81 109l-4 12h8M223 108l4 13h9',ink,4)
 }else if(kind==='fork'){
  viewport(46,3,211);
  graphic=window(95,24,1.19)+path('M52 66H113V82H161L171 103H59L51 96Z',c)+box(57,69,23,17,steel)+vent(86,70,5)+box(174,8,13,108,ink)+box(178,13,4,91,skin)+line('M190 65V119H250',ink,4)+wheel(80,15)+wheel(149,21)
 }else if(kind==='skid'||kind==='track'){
  viewport(52,14,196);
  graphic=path('M56 49H123L170 88V108H63Z',c)+window(93,31,1.14)+line('M104 38v28m8-28v28m8-28v28',steel,2)+path('M66 35L81 32 105 75 161 79 196 106 184 112 150 93H87Z','#eb5b2c')+hydraulic(73,88,8,-44,c)+dot(76,44,5,skin)+bucket(191,80,'#e39621')+(kind==='skid'?wheel(90,20)+wheel(147,20):track(58,92,119))
 }else if(kind==='exc'){
  viewport(21,0,260);
  graphic=track(43,92,135)+box(30,68,126,22,c,7)+window(84,23,1)+vent(50,73,6)+path('M130 74L175 12 196 9 237 73 228 77 187 27 153 82Z',c)+hydraulic(155,72,31,-51,c)+line('M195 16L241 63',ink,3)+path('M227 72L242 64 259 115 225 112 202 97 231 103Z',steel)+dot(188,16,5,skin)+dot(236,71,4,skin)
 }else if(kind==='loader'){
  viewport(6,4,292);
  graphic=box(11,60,187,41,c)+window(83,17,1.16)+box(19,49,48,15,c)+vent(28,66,7)+line('M141 55L235 103',ink,18)+line('M141 55L235 103',c,13)+hydraulic(141,73,87,28,c)+bucket(240,79,c)+wheel(58,27)+wheel(180,27)
 }else if(kind==='tower'){
  viewport(102,0,98);
  graphic=box(124,66,54,49,c,5)+box(134,78,34,21,deep)+box(145,22,11,49,steel)+line('M117 23H184M151 23V5',ink,5)+[110,154].map(x=>box(x,6,38,15,ink)+box(x+4,9,29,8,'#ffdf8a')).join('')+wheel(132,9)+wheel(171,9)
 }else if(kind==='crane'){
  viewport(8,13,288);
  graphic=box(12,72,226,32,c,4)+box(18,79,42,14,steel)+window(160,37,.86)+path('M37 29L63 26 277 34 276 45 45 45Z',c)+line('M106 29v14M198 32v10',ink,4)+hydraulic(77,70,47,-26,c)+box(36,46,61,25,ink)+line('M275 42V90',ink,3)+dot(275,42,6,steel)+path('M270 90v7q6 9 12 0',c)+wheel(65,20)+wheel(192,20)
 }else if(kind==='yard'||kind==='pickup'||kind==='semi'){
  viewport(12,kind==='pickup'?29:3,275);
  graphic=box(20,88,244,15,ink)+ (kind==='pickup'?path('M16 64H120L137 37H201L225 64 276 73V103H20Z',c)+path('M135 62L145 42H175V62ZM182 42H198L217 62H182Z',glass)+line('M122 61v34m59-34v34M25 71h86',deep):kind==='yard'?box(143,67,123,36,c)+window(178,17,1.25)+box(50,82,80,8,steel)+vent(152,69)+line('M155 66V19',ink,6):path('M80 90V20L112 9H150L197 58 219 62 266 73V102H106Z',c)+path('M150 32H163L189 58H150Z',glass)+box(104,31,22,24,deep)+line('M139 29V84M213 68v22',ink)+vent(228,73,5)+box(68,13,10,73,steel))+box(262,83,14,8,'#ffe8aa')+wheel(53,18)+(kind==='semi'?wheel(94,18):'')+wheel(231,19)
 }else{
  viewport(86,9,128);graphic=box(95,18,110,104,'#ebf1f4',12,steel,2)+line('M135 52C135 27 171 33 168 52C168 65 150 65 150 80',steel,9)+dot(150,97,5,steel,steel)
 }
 return {graphic,viewBox:[left,top,width,127-top]}
}
export function machine(kind,make=''){
 const {graphic,viewBox}=drawing(kind,make)
 return '<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="'+viewBox.join(' ')+'" preserveAspectRatio="xMidYMax meet">'+graphic+'</svg>'
}
