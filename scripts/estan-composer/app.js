'use strict';
const $=id=>document.getElementById(id), media=JSON.parse($('media').textContent), clips=new Map(media.clips.map(c=>[c.id,c]));
const FPS=24,W=960,H=540, preset={sweep:{skip:4,variation:1,match:6,flight:8,burst:0.45},brisk:{skip:3,variation:0,match:5,flight:7,burst:.4},readable:{skip:6,variation:1,match:8,flight:10,burst:.5}};
const xy={source:[38,67,404,406],portrait:[516,39,401,462],final:[298,39,364,397],text:[480,470,23]};
const fields={skip:['Passing photo',1,14,1],variation:['Timing variation',0,4,1],match:['Match pause',1,48,1],flight:['Fragment travel',3,36,1],burst:['Later pace',.2,1,.05],move:['Portrait move',0,96,1],searchOut:['Search fade-out',0,96,1],textDelay:['Text delay',0,120,1],textIn:['Text fade-in',0,96,1],hold:['Closing hold',12,240,1],fade:['Final fade-out',0,96,1]};
const closeKeys=['move','searchOut','textDelay','textIn','hold','fade'];
const fonts=['System sans','Helvetica Neue','Arial','Georgia','Palatino','Times New Roman','Courier New','Custom installed font'];
const clone=x=>JSON.parse(JSON.stringify(x)), limit=(x,a,b)=>Math.max(a,Math.min(b,x));
const mixture=(a,b,t)=>a+(b-a)*t,ease=t=>t*t*(3-2*t);
function initial(){return {schema:'estan-composer/1',preset:'sweep',...preset.sweep,move:18,searchOut:18,textDelay:12,textIn:8,hold:95,fade:13,font:'System sans',installedFont:'',weight:400,align:'center',layout:clone(xy),sequence:[...clips.keys()].map(id=>({id,on:true,caption:clips.get(id).name})),resolution:1080}}
function validate(o){
 if(!o||o.schema!=='estan-composer/1'||!Array.isArray(o.sequence)||o.sequence.length!==clips.size)throw Error('This is not a compatible composition.');
 let s=initial();
 for(const [k,[,a,b,step]] of Object.entries(fields)) {
  const v=o[k]??s[k]; if(typeof v!=='number'||!Number.isFinite(v)||v<a||v>b||step===1&&!Number.isInteger(v))throw Error('Invalid '+k+'.');s[k]=v
 }
 for(const [name,a] of Object.entries(xy)){
  const v=o.layout&&o.layout[name]; if(!Array.isArray(v)||v.length!==a.length||!v.every(Number.isFinite))throw Error('Invalid layer position.');
  s.layout[name]=fitBounds(name,v);
 }
 const seen=new Set(); s.sequence=o.sequence.map(c=>{
  if(!c||!clips.has(c.id)||seen.has(c.id)||typeof c.on!=='boolean'||typeof c.caption!=='string'||c.caption.length>100)throw Error('Invalid sequence.');
  seen.add(c.id);return {id:c.id,on:c.on,caption:c.caption}
 });
 if(!s.sequence.some(c=>c.on))throw Error('Keep at least one portrait in the sequence.');
 if(![540,720,1080].includes(o.resolution))throw Error('Invalid resolution.');
 s.resolution=o.resolution;
 if(o.font!==undefined&&(!fonts.includes(o.font)||![300,400,500,600,700].includes(o.weight)||!['left','center','right'].includes(o.align)||typeof o.installedFont!=='string'||o.installedFont.length>64))throw Error('Invalid typography.');
 if(o.font!==undefined)Object.assign(s,{font:o.font,installedFont:o.installedFont,weight:o.weight,align:o.align});
 s.preset=Object.hasOwn(preset,o.preset)&&Object.entries(preset[o.preset]).every(([k,v])=>s[k]===v)?o.preset:'custom';
 return s;
}
function fitBounds(l,b){
 let [x,y,w,h]=b;
 if(l==='text')return [limit(x,0,W),limit(y,0,H),limit(w,8,75)];
 w=limit(w,40,W);h=limit(h,40,H);return [limit(x,0,W-w),limit(y,0,H-h),w,h];
}
let settings=initial();try{const raw=localStorage.getItem('estan-composer-v1');if(raw)settings=validate(JSON.parse(raw))}catch{}
let selected=settings.sequence.find(x=>x.on).id,view='timeline',layer='source',model,frame=0,playing=false,anchor=0,offset=0,drag=null,images={},busy=false,ready=false,stopAt=null;
const canvas=$('stage'),ctx=canvas.getContext('2d',{alpha:false}),caches=new Map(),controls={};
const listImages=[...Object.entries(media.images).map(([i,x])=>['p'+i,x.uri]),...media.clips.flatMap(c=>c.events.flatMap((e,j)=>e.hit?[[c.id+'-'+j,e.patch]]:[]))];
async function preload(){
 let i=0;
 await Promise.all(Array.from({length:8},async()=>{while(i<listImages.length){const [key,url]=listImages[i++];const im=new Image();im.src=url;await im.decode();images[key]=im;}}));
}
function timeline(s){
 let total=0;const pieces=[],groups=[];let n=0;
 for(const item of s.sequence.filter(x=>x.on)){
  const c=clips.get(item.id),start=total,hitCount=c.events.filter(x=>x.hit).length;let index=0,count=0;
  for(const e of c.events){
   let frames=Math.max(1,s.skip+s.variation-index%(s.variation*2+1));
   let dwell=0,travel=0;
   if(e.hit){
    const rate=count<8?1:mixture(1,s.burst,Math.max(0,(count-8)/Math.max(1,hitCount-9)));
    dwell=Math.max(2,Math.round(s.match*rate));travel=Math.max(4,Math.round(s.flight*rate));frames=dwell+travel;
   }
   pieces.push({start:total,end:total+frames,type:e.hit?'hit':'skip',c,e,k:index,count,item,dwell,travel});
   total+=frames;if(e.hit)count++;index++;
  }
  const endStart=total;
  const settled=Math.max(s.move,s.searchOut,s.textDelay+s.textIn);
  pieces.push({start:total,end:total+settled+s.hold+s.fade,type:'end',c,k:c.events.length,count,item,settled});
  total+=settled+s.hold+s.fade;
  groups.push({id:c.id,start,end:total,endStart});n++;
 }
 return {pieces,total,groups}
}
function current(m,f){
 let n=0,h=m.pieces.length-1;f=limit(f,0,m.total-1);
 while(n<h){const mid=(n+h)>>1;if(f<m.pieces[mid].end)h=mid;else n=mid+1}
 return m.pieces[n];
}
function contain(ow,oh,b){const a=Math.min(b[2]/ow,b[3]/oh),w=a*ow,h=a*oh;return [b[0]+(b[2]-w)/2,b[1]+(b[3]-h)/2,w,h];}
function thumbBox(e,b){const v=images['p'+e.i];return contain(v.width,v.height,b)}
function composite(c,k){
 let v=caches.get(c.id);if(!v){const a=document.createElement('canvas');[a.width,a.height]=c.size;v={a,q:a.getContext('2d',{alpha:false}),i:0};v.q.fillRect(0,0,...c.size);caches.set(c.id,v);}
 if(v.i>k){v.q.fillStyle='#000';v.q.fillRect(0,0,...c.size);v.i=0;}
 while(v.i<k){const e=c.events[v.i];if(e.hit)v.q.drawImage(images[c.id+'-'+v.i],...e.dst);v.i++}
 return v.a;
}
function draw(c2,s,p,f,guide=false,dragLayer=null){
 const l=s.layout, q=limit(f-p.start,0,p.end-p.start-1);
 c2.save();c2.scale(c2.canvas.width/W,c2.canvas.height/H);c2.fillStyle='#000';c2.fillRect(0,0,W,H);
 const rec=composite(p.c,p.k);
 let rb=contain(...p.c.size,l.portrait);
 if(p.type==='end'){
  const t=s.move?ease(limit((q+1)/s.move,0,1)):1;
  const leftAlpha=s.searchOut?1-ease(limit((q+1)/s.searchOut,0,1)):0;
  const last=p.c.events.at(-1);
  if(leftAlpha>0){c2.globalAlpha=leftAlpha;c2.drawImage(images['p'+last.i],...thumbBox(last,l.source));}
  c2.globalAlpha=1;
  if(s.fade&&q>=p.settled+s.hold)c2.globalAlpha=Math.max(0,1-(q-p.settled-s.hold+1)/s.fade);
  rb=rb.map((v,i)=>mixture(v,contain(...p.c.size,l.final)[i],t));c2.drawImage(rec,...rb);
  const caption=p.item.caption.trim(); if(caption&&q>=s.textDelay){
   const family=s.font==='System sans'?'':s.font==='Custom installed font'?s.installedFont.trim():s.font;
   c2.fillStyle='#e1e1e1';c2.font=s.weight+' '+l.text[2]+'px '+(family?JSON.stringify(family)+', ':'')+'system-ui, sans-serif';c2.textAlign=s.align;c2.textBaseline='middle';
   c2.globalAlpha*=s.textIn?limit((q-s.textDelay+1)/s.textIn,0,1):1;
   const room=s.align==='left'?W-l.text[0]:s.align==='right'?l.text[0]:2*Math.min(l.text[0],W-l.text[0]);
   if(room>0)c2.fillText(caption,l.text[0],l.text[1],Math.min(W-40,room));
  }
 }else{
  const sb=thumbBox(p.e,l.source), source=images['p'+p.e.i];
  if(p.type==='skip'){
   // Still legible as real photographs, with no grey wash/flash frames.
   c2.filter='contrast(0.84) brightness(0.88)';c2.drawImage(source,...sb);c2.filter='none';
  }else c2.drawImage(source,...sb);
  c2.drawImage(rec,...rb);
  if(p.type==='hit'&&q>=p.dwell){
   const e=p.e, t=ease(limit((q-p.dwell+1)/p.travel,0,1)),[x,y,w,h]=e.dst;
   const a=[sb[0]+e.src[0]*sb[2],sb[1]+e.src[1]*sb[3],e.src[2]*sb[2],e.src[3]*sb[3]];
   const b=[rb[0]+x/p.c.size[0]*rb[2],rb[1]+y/p.c.size[1]*rb[3],w/p.c.size[0]*rb[2],h/p.c.size[1]*rb[3]];
   c2.drawImage(images[p.c.id+'-'+p.k],...a.map((v,i)=>mixture(v,b[i],t)));
  }
 }
 c2.restore();
 if(guide){
  for(const k of (view==='end'?['final','text']:['source','portrait'])){
   const b=k==='text'?[l.text[0]-135,l.text[1]-18,270,36]:l[k];
   c2.strokeStyle=k===dragLayer?'#cae8a3':'#82937a';c2.lineWidth=k===dragLayer?2:1;c2.setLineDash([7,5]);c2.strokeRect(...b);c2.setLineDash([]);
  }
 }
}
function clock(n){const t=Math.floor(n/FPS);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');}
function status(t){$('status').textContent=t}
function persist(){try{localStorage.setItem('estan-composer-v1',JSON.stringify(settings))}catch{}}
function targetFrame(id,ending=false){const old=model.groups.find(x=>x.id===id)||model.groups[0];return ending?old.endStart+22:old.start;}
function layoutSample(){
 const g=model.groups.find(x=>x.id===selected)||model.groups[0];
 if(view==='end')return g.endStart+Math.max(settings.move,settings.searchOut,settings.textDelay+settings.textIn)+3;
 return model.pieces.find(x=>x.c.id===g.id&&x.type==='hit'&&x.count>=Math.round(x.c.events.filter(e=>e.hit).length*.65)).start;
}
function track(){
 const q=$('timeline').getContext('2d'),w=q.canvas.width; q.fillStyle='#232823';q.fillRect(0,0,w,20);
 for(const p of model.pieces){q.fillStyle=p.type==='end'?'#a1aa94':p.type==='hit'?'#87a968':'#41493d';q.fillRect(p.start/model.total*w,5,Math.max(.7,(p.end-p.start)/model.total*w),10);}
 for(const g of model.groups){q.fillStyle='#d4dccf';q.fillRect(g.start/model.total*w,2,1,16);}
 q.fillStyle='#fff';q.fillRect(limit(frame/model.total*w,0,w-1),0,1.5,20);
}
function paint(){
 if(!ready)return;
 const f=view==='timeline'?frame:layoutSample(),p=current(model,f);
 draw(ctx,settings,p,f,view!=='timeline',layer);
 $('event').textContent=view!=='timeline'?'Drag to position':p.type==='end'?'Portrait / name':p.type==='hit'?'Match '+(p.count+1):'Passing photograph';
 $('seek').value=frame;$('time').textContent=clock(frame)+' / '+clock(model.total);track();
}
function update(remember=true,original=null){
 const key=original||(!model?null:current(model,frame));
 const fraction=key?limit((frame-key.start)/Math.max(1,key.end-key.start),0,1):0;
 model=timeline(settings);
 if(key){
  const revised=model.pieces.find(p=>p.c.id===key.c.id&&p.type===key.type&&p.k===key.k);
  frame=revised?Math.min(revised.end-1,revised.start+Math.round(fraction*(revised.end-revised.start))):limit(frame,0,model.total-1);
 }
 $('seek').max=model.total-1;$('preset').value=settings.preset;$('resolution').value=settings.resolution;
 for(const [id,input] of Object.entries(controls))input.value=settings[id];
 syncTypography();
 if(remember)persist();paint();
}
function makeField(holder,key,label,min,max,step,get,onchange){
 const l=document.createElement('div');l.className='field';
 const tag=document.createElement('label'),i=document.createElement('input');
 i.id='field-'+key;tag.htmlFor=i.id;tag.textContent=label;i.type='number';i.value=get();i.min=min;i.max=max;i.step=step;
 i.addEventListener('change',()=>{const v=Number(i.value);onchange(limit(Number.isFinite(v)&&i.value!==''?v:get(),min,max));i.value=get();});
 l.append(tag,i);holder.append(l);return i;
}
for(const [k,a] of Object.entries(fields)){
 controls[k]=makeField($(closeKeys.includes(k)?'closing':'rhythm'),k,...a,()=>settings[k],v=>{pause();settings[k]=a[3]===1?Math.round(v):v;if(!closeKeys.includes(k))settings.preset='custom';update()});
}
function geometry(){
 const h=$('geometry');h.replaceChildren();$('layer').value=layer;
 for(const [i,t] of (layer==='text'?['X','Y','Size']:['X','Y','Width','Height']).entries()){
  makeField(h,'layer-'+i,t,0,[W,H,layer==='text'?75:W,H][i],1,()=>Math.round(settings.layout[layer][i]),v=>{
   const b=settings.layout[layer].slice();b[i]=Math.round(v);settings.layout[layer]=fitBounds(layer,b);persist();paint();
   for(const [j,input] of [...h.querySelectorAll('input')].entries())input.value=Math.round(settings.layout[layer][j]);
  })
 }
}
function button(label,title,fn){const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-label',title);b.onclick=fn;return b;}
function clipList(){
 $('clips').replaceChildren();
 settings.sequence.forEach((x,i)=>{
  const d=document.createElement('div');d.className='clip'+(x.id===selected?' active':'');
  const on=document.createElement('input');on.type='checkbox';on.checked=x.on;on.setAttribute('aria-label','Include '+clips.get(x.id).name);
  on.onchange=()=>{pause();if(!on.checked&&settings.sequence.filter(s=>s.on).length<=1){on.checked=true;status('Keep at least one portrait in the sequence.');return;}
   x.on=on.checked;if(!x.on&&x.id===selected)selected=settings.sequence.find(v=>v.on).id;update();clipList();};
  const name=button(clips.get(x.id).name,'Edit '+clips.get(x.id).name,()=>{pause();selected=x.id;if(x.on)frame=targetFrame(x.id);clipList();paint()});name.className='name';name.title=clips.get(x.id).name;
  function move(j){pause();[settings.sequence[i],settings.sequence[j]]=[settings.sequence[j],settings.sequence[i]];update();clipList()}
  const up=button('↑','Move '+clips.get(x.id).name+' earlier',()=>move(i-1));up.disabled=i===0;
  const down=button('↓','Move '+clips.get(x.id).name+' later',()=>move(i+1));down.disabled=i===settings.sequence.length-1;
  d.append(on,name,up,down);$('clips').append(d)
 });
 $('caption').value=settings.sequence.find(x=>x.id===selected).caption
}
function changeView(v,l=null){
 pause();view=v;layer=l||(v==='end'?'final':'source');geometry();
 for(const b of document.querySelectorAll('[data-view]'))b.classList.toggle('active',b.dataset.view===v);
 paint();
}
function pause(){playing=false;$('play').textContent='Play';$('play').setAttribute('aria-label','Play preview');}
function playback(t){
 if(!playing)return;
 frame=offset+Math.floor((t-anchor)*FPS/1000);const end=stopAt??model.total;if(frame>=end){frame=end-1;pause();paint();return;}
 paint();requestAnimationFrame(playback)
}
function play(until=null){
 if(!ready)return;if(playing){pause();return}
 if(view!=='timeline')changeView('timeline');if(frame>=model.total-1)frame=0;
 stopAt=typeof until==='number'?until:null;offset=frame;anchor=performance.now();playing=true;$('play').textContent='Pause';$('play').setAttribute('aria-label','Pause preview');requestAnimationFrame(playback);
}
$('play').onclick=()=>play();
$('play-ending').onclick=()=>{
 if(!ready)return;changeView('timeline');
 const g=model.groups.find(x=>x.id===selected)||model.groups[0];frame=g.endStart;play(g.end);
};
$('seek').oninput=e=>{if(!ready)return;changeView('timeline');frame=Number(e.target.value);paint()};
$('timeline').onclick=e=>{if(!ready)return;changeView('timeline');frame=Math.round(e.offsetX/e.target.clientWidth*(model.total-1));paint()};
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>{if(ready)changeView(b.dataset.view)};
for(const [id,dir] of [['next',1],['back',-1]])$(id).onclick=()=>{if(!ready)return;changeView('timeline');const a=model.pieces.filter(p=>p.type==='hit');const q=dir>0?a.find(x=>x.start>frame):a.findLast(x=>x.start<frame);if(q){frame=q.start;paint();}};
$('preset').onchange=e=>{pause();const v=e.target.value;if(v!=='custom')Object.assign(settings,preset[v]);settings.preset=v;update()};
$('layer').onchange=e=>{const v=e.target.value;changeView(v==='text'||v==='final'?'end':'layout',v);$('layout-panel').open=true};
$('reset-layout').onclick=()=>{settings.layout=clone(xy);geometry();persist();paint()};
function syncTypography(){
 $('font').value=settings.font;$('font-weight').value=settings.weight;$('text-align').value=settings.align;
 $('installed-font').value=settings.installedFont;$('installed-font').disabled=settings.font!=='Custom installed font';
}
function showType(){if(view!=='end')changeView('end','text');persist();paint()}
$('font').onchange=e=>{settings.font=e.target.value;syncTypography();showType()};
$('font-weight').onchange=e=>{settings.weight=Number(e.target.value);showType()};
$('text-align').onchange=e=>{settings.align=e.target.value;showType()};
$('installed-font').oninput=e=>{settings.installedFont=e.target.value;showType()};
$('caption').oninput=e=>{const item=settings.sequence.find(x=>x.id===selected);item.caption=e.target.value;persist();paint()};
$('resolution').onchange=e=>{settings.resolution=Number(e.target.value);persist()};
function pxy(e){const b=canvas.getBoundingClientRect();return [(e.clientX-b.left)*W/b.width,(e.clientY-b.top)*H/b.height]}
canvas.onpointerdown=e=>{
 if(!ready||view==='timeline'||e.button!==0)return;
 const [x,y]=pxy(e);const keys=layer==='text'?['text','final']:(view==='end'?['final','text']:['source','portrait']);
 const hit=keys.find(k=>{const v=settings.layout[k],b=k==='text'?[v[0]-135,v[1]-18,270,36]:v;return x>=b[0]&&x<=b[0]+b[2]&&y>=b[1]&&y<=b[1]+b[3]});
 if(!hit)return;layer=hit;$('layout-panel').open=true;geometry();drag={x,y,b:settings.layout[layer].slice()};canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
 if(!drag)return;const [x,y]=pxy(e);const b=drag.b.slice();b[0]+=x-drag.x;b[1]+=y-drag.y;
 settings.layout[layer]=fitBounds(layer,b);[...$('geometry').querySelectorAll('input')].forEach((r,i)=>r.value=Math.round(settings.layout[layer][i]));paint();
};
canvas.onpointerup=canvas.onpointercancel=()=>{if(drag){drag=null;persist();}};
window.addEventListener('keydown',e=>{
 if(!ready||e.repeat||e.target.closest('input,select,textarea,button,summary'))return;
 if(e.code==='Space'){e.preventDefault();play()}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();pause();frame=limit(frame+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?24:1),0,model.total-1);paint()}
});
function download(blob,name){
 const a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),60000)
}
$('save').onclick=()=>{download(new Blob([JSON.stringify(settings,null,2)+'\n'],{type:'application/json'}),'estan-composition.json');status('Composition settings saved.')};
$('open').onclick=()=>$('file').click();
$('file').onchange=async e=>{if(!ready)return;const f=e.target.files[0];e.target.value='';if(!f)return;
 try{if(f.size>15000)throw Error('Settings file is too large.');const s=validate(JSON.parse(await f.text()));pause();settings=s;selected=s.sequence.find(x=>x.on).id;model=null;frame=0;update();clipList();changeView('timeline');status('Composition settings opened.')}
 catch(e){status(e.message)}
};
const bytes=(...a)=>Uint8Array.from(a), encStr=s=>new TextEncoder().encode(s), cat=parts=>{
 const b=new Uint8Array(parts.reduce((a,p)=>a+p.length,0));let off=0;
 for(const p of parts){b.set(p,off);off+=p.length}return b;
};
function uint(n){const a=[];do{a.unshift(n%256);n=Math.floor(n/256)}while(n);return bytes(...a)}
function vint(n){
 let w=1;while(n>=2**(7*w)-1)w++;
 let a=new Uint8Array(w);
 for(let j=w-1;j>=0;j--){a[j]=n%256;n=Math.floor(n/256);}
 a[0]|=1<<(8-w);return a;
}
function f64(v){const a=new Uint8Array(8);new DataView(a.buffer).setFloat64(0,v);return a}
const elem=(id,data)=>cat([uint(id),vint(data.length),data]), el=(id,...a)=>elem(id,cat(a)), en=(id,n)=>elem(id,uint(n)), es=(id,s)=>elem(id,encStr(s));
function webm(w,h,frames,encoded){
 const header=el(0x1a45dfa3,en(0x4286,1),en(0x42f7,1),en(0x42f2,4),en(0x42f3,8),es(0x4282,'webm'),en(0x4287,2),en(0x4285,2));
 const info=el(0x1549a966,en(0x2ad7b1,1000000),es(0x4d80,'Estan Composer'),es(0x5741,'Estan Composer'),elem(0x4489,f64(frames*1000/FPS)));
 const track=el(0x1654ae6b,el(0xae,en(0xd7,1),en(0x73c5,1),en(0x83,1),en(0x9c,0),es(0x86,'V_VP8'),en(0x23e383,Math.round(1e9/FPS)),el(0xe0,en(0xb0,w),en(0xba,h))));
 const clusters=[],cues=[];let blocks=[],time=0,offset=info.length+track.length;
 function close(){
  if(!blocks.length)return;
  const c=el(0x1f43b675,en(0xe7,time),...blocks);clusters.push(c);
  cues.push(el(0xbb,en(0xb3,time),el(0xb7,en(0xf7,1),en(0xf1,offset))));offset+=c.length;blocks=[];
 }
 for(const c of encoded){
  const t=Math.round(c.timestamp/1000);
  if(c.key){close();time=t;}
  const dt=t-time;if(dt<0||dt>32767)throw Error('Unexpected encoder timecode.');
  blocks.push(el(0xa3,bytes(0x81,dt>>8,dt&255,c.key?0x80:0),c.data));
 }
 close();
 const seek=el(0x1c53bb6b,...cues);
 const length=offset+seek.length;
 return new Blob([header,uint(0x18538067),vint(length),info,track,...clusters,seek],{type:'video/webm'});
}
let cancel=false;
async function render(){
 if(busy){cancel=true;return}
 if(!ready)return;pause();cancel=false;busy=true;$('export').textContent='Cancel render';
 const snap=clone(settings),m=timeline(snap),w=snap.resolution*16/9,h=snap.resolution,cv=document.createElement('canvas');
 cv.width=w;cv.height=h;const c=cv.getContext('2d',{alpha:false}),encoded=[];let problem,encoder;
 try{
  if(typeof VideoEncoder==='undefined')throw Error('Video export needs desktop Chrome or Chromium. Composition settings can still be saved.');
  const config={codec:'vp8',width:w,height:h,bitrate:h===1080?10500000:5500000,framerate:FPS,latencyMode:'quality',hardwareAcceleration:'prefer-software'};
  if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('This browser cannot encode this resolution. Try desktop Chrome or a smaller size.');
  encoder=new VideoEncoder({output(chunk){const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);encoded.push({timestamp:chunk.timestamp,key:chunk.type==='key',data});},error(e){problem=e}});
  encoder.configure(config);
  for(let i=0;i<m.total;i++){
   if(cancel)throw Error('Render cancelled. Your settings are intact.');
   if(problem)throw problem;
   draw(c,snap,current(m,i),i);const timestamp=Math.round(i*1e6/FPS);
   const f=new VideoFrame(cv,{timestamp,duration:Math.round((i+1)*1e6/FPS)-timestamp});
   try{encoder.encode(f,{keyFrame:i%(FPS*2)===0})}finally{f.close()}
   if(i%12===0||encoder.encodeQueueSize>24){
    status('Rendering '+Math.floor(100*i/m.total)+'% · '+clock(i)+' / '+clock(m.total));
    while(encoder.encodeQueueSize>24&&!problem&&!cancel)await new Promise(r=>setTimeout(r,6));
    await new Promise(r=>setTimeout(r,0));
   }
  }
  await encoder.flush();if(problem)throw problem;if(cancel)throw Error('Render cancelled. Your settings are intact.');
  if(encoded.length!==m.total||!encoded[0].key||encoded.some((x,i)=>x.timestamp!==Math.round(i*1e6/FPS)))throw Error('Frame verification failed. No video saved.');
  download(webm(w,h,m.total,encoded),'Estan-en-todas-partes-'+h+'p.webm');status('Video downloaded · '+clock(m.total)+' · '+h+'p');
 }catch(e){status(e.message||String(e))}
 finally{if(encoder&&encoder.state!=='closed')encoder.close();busy=false;$('export').textContent='Render video';paint()}
}
$('export').onclick=render;
$('export').disabled=true;$('play').disabled=true;
preload().then(()=>{
 ready=true;update(false);clipList();geometry();$('export').disabled=false;$('play').disabled=false;
 status('Private media loaded · nothing is uploaded.');
}).catch(()=>{status('Media failed to load. Download a fresh copy of the composer.');$('event').textContent='Media unavailable';});
