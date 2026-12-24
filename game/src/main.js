// Emberfall Vale — a small original open world in one canvas.
// Cross a hand-placed vale on foot or horseback, follow the golden route on
// the map, talk to the vale-folk, gather ember shards and relight five beacons.
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
let W = 0, H = 0, DPR = 1;
function resize(){ // 精致像素风: render at 640x360, upscale nearest-neighbour
  W = 854; H = 480; cv.width = W; cv.height = H;
  cv.style.width='100vw'; cv.style.height='100vh'; cv.style.imageRendering='pixelated';
  ctx.imageSmoothingEnabled=false; }
addEventListener('resize', resize); resize();

const WORLD = { w: 3600, h: 2600 };
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const dist = (a,b)=>Math.hypot(a.x-b.x, a.y-b.y);
let seed = 1234567; const rnd = ()=> (seed = (seed*1103515245+12345)&0x7fffffff) / 0x7fffffff;

// ---------- the vale, placed by hand ----------
const LANDMARKS = [
 {id:'village', name:'Tallowbrook Village', x:520, y:2050, kind:'village'},
 {id:'mill',    name:'Old Saffron Mill',    x:1180,y:1680, kind:'mill'},
 {id:'tower',   name:'Beacon Tower',        x:1750,y:1050, kind:'tower'},
 {id:'ruins',   name:'Sunken Ruins',        x:2550,y:1750, kind:'ruins'},
 {id:'shrine',  name:'Shrine of First Rain',x:2900,y:820,  kind:'shrine'},
 {id:'lighthouse',name:'Vale Lighthouse',   x:3250,y:350,  kind:'lighthouse'},
 {id:'ford',    name:'Heron Ford',          x:1500,y:2050, kind:'ford'},
 {id:'orchard', name:'Cider Orchard',       x:850, y:900,  kind:'orchard'},
];
const BEACONS = [
 {x:1180,y:1560,name:'Mill Beacon',lit:false},
 {x:1750,y:920, name:'Tower Beacon',lit:false},
 {x:2550,y:1620,name:'Ruins Beacon',lit:false},
 {x:2900,y:700, name:'Shrine Beacon',lit:false},
 {x:3250,y:240, name:'Lighthouse Beacon',lit:false},
];
const NPCS = [
 {x:560,y:1990,name:'Elder Maren',color:'#b8574d',line:'The beacons went dark at dusk, courier. Five embers, five flames — the vale is yours to cross.'},
 {x:1140,y:1740,name:'Miller Tobin',color:'#4d7ab8',line:'Mind the wolves past the ford. Your mare, Bramble, waits by my fence — press F to ride.'},
 {x:2520,y:1810,name:'Archivist Pell',color:'#7a4db8',line:'The ruins remember every road. Follow the gold thread on your map; it never lies.'},
 {x:2860,y:880,name:'Rain-Keeper Sio',color:'#4db87a',line:'Light the shrine last but one, and the lighthouse will answer.'},
];
const SHARDS = [];
for (let i=0;i<14;i++) SHARDS.push({x:300+rnd()*3000, y:300+rnd()*2000, got:false, ph:rnd()*6.28});
const TREES=[], ROCKS=[], HOUSES=[], FLOWERS=[];
for (let i=0;i<420;i++){ const x=rnd()*WORLD.w, y=rnd()*WORLD.h;
  if (Math.abs(y-(2100-x*0.42))<90) continue; TREES.push({x,y,s:.7+rnd()*.9,hue:rnd()}); }
for (let i=0;i<90;i++) ROCKS.push({x:rnd()*WORLD.w,y:rnd()*WORLD.h,s:.5+rnd()*1.4});
for (let i=0;i<260;i++) FLOWERS.push({x:rnd()*WORLD.w,y:rnd()*WORLD.h,c:['#e8b4c8','#f2d38a','#c8b4e8','#fff'][i%4]});
for (let i=0;i<9;i++) HOUSES.push({x:380+(i%3)*150+rnd()*40, y:1920+Math.floor(i/3)*130+rnd()*30, w:84, h:64, roof:['#a34a3a','#7a5a3a','#5a6e8a'][i%3]});
const WOLVES = Array.from({length:9},(_,i)=>({x:1400+rnd()*1800,y:600+rnd()*1600,hp:3,ph:rnd()*6.28,dead:false}));
const ROADS = [ [[520,2050],[1180,1680],[1750,1050],[2550,1750]], [[1750,1050],[2900,820],[3250,350]], [[520,2050],[1500,2050],[2550,1750]], [[850,900],[1750,1050]] ];

// ---------- state ----------
const P = { x:520, y:2120, vx:0, vy:0, dir:1, walk:0, hp:10, shards:0, riding:false, swing:0 };
const horse = { x:1080, y:1800, dir:1 };
let mode = 'title', t = 0, dayT = 0.32, msg = '', msgT = 0, talk = null, mapOpen = false, won = false, startT = 0;
const keys = {};
addEventListener('keydown', e=>{ keys[e.key.toLowerCase()] = true;
  if (mode==='title' && (e.key==='Enter'||e.key===' ')) start();
  else if (e.key.toLowerCase()==='m') mapOpen = !mapOpen;
  else if (e.key.toLowerCase()==='f') toggleRide();
  else if (e.key.toLowerCase()==='e') interact();
  else if (e.key===' ') swing();
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault(); });
addEventListener('keyup', e=> keys[e.key.toLowerCase()] = false);
cv.addEventListener('pointerdown', e=>{ if (mode==='title') start(); else swing(); });

function start(){ mode='play'; startT=t; say('Elder Maren: relight the five beacons. Follow the gold route — press M for the map.'); }
function say(s){ msg=s; msgT=6; statusEl.textContent=s; }
function nextBeacon(){ return BEACONS.find(b=>!b.lit); }
function toggleRide(){ if (mode!=='play') return;
  if (P.riding){ P.riding=false; horse.x=P.x+30; horse.y=P.y+10; say('You slip down from Bramble.'); }
  else if (dist(P,horse)<90){ P.riding=true; say('Bramble stamps, ready. Shift to gallop.'); }
  else say('Bramble is not near — she waits by the mill fence.'); }
function swing(){ if (mode!=='play'||P.swing>0) return; P.swing=.28;
  for (const w of WOLVES) if (!w.dead && dist(P,w)<78){ w.hp--; if (w.hp<=0){ w.dead=true; say('The wolf flees into the pines.'); } } }
function interact(){ if (mode!=='play') return;
  for (const n of NPCS) if (dist(P,n)<80){ talk=n; say(n.name+': “'+n.line+'”'); return; }
  const b = BEACONS.find(b=>!b.lit && dist(P,b)<95);
  if (b){ if (P.shards>=1){ P.shards--; b.lit=true;
      say(b.name+' catches — '+BEACONS.filter(x=>x.lit).length+' of 5 beacons lit.');
      if (BEACONS.every(x=>x.lit)){ won=true; mode='end'; } }
    else say(b.name+' is cold. It needs an ember shard — they glint across the vale.'); return; }
  say('Nothing to do here. The gold route leads on.'); }

// ---------- update ----------
function update(dt){ t+=dt; dayT=(dayT+dt/240)%1; if (msgT>0) msgT-=dt; if (P.swing>0)P.swing-=dt;
  if (mode!=='play') return;
  let dx=(keys['d']||keys['arrowright']?1:0)-(keys['a']||keys['arrowleft']?1:0);
  let dy=(keys['s']||keys['arrowdown']?1:0)-(keys['w']||keys['arrowup']?1:0);
  const run = keys['shift'];
  const speed = P.riding ? (run?520:340) : (run?300:190);
  const m = Math.hypot(dx,dy)||1;
  P.x = clamp(P.x + dx/m*speed*dt*(dx||dy?1:0), 40, WORLD.w-40);
  P.y = clamp(P.y + dy/m*speed*dt*(dx||dy?1:0), 40, WORLD.h-40);
  if (dx) P.dir = Math.sign(dx);
  if (dx||dy) P.walk += dt*(P.riding?10:8);
  if (P.riding){ horse.x=P.x; horse.y=P.y; horse.dir=P.dir; }
  for (const s of SHARDS) if (!s.got && dist(P,s)<42){ s.got=true; P.shards++; say('Ember shard gathered ('+P.shards+' carried).'); }
  for (const w of WOLVES){ if (w.dead) continue; const d=dist(P,w);
    if (d<300 && d>52){ w.x+=(P.x-w.x)/d*95*dt; w.y+=(P.y-w.y)/d*95*dt; w.ph+=dt*9; }
    else if (d<=52 && Math.random()<dt*.7){ P.hp=Math.max(1,P.hp-1); say('A wolf snaps at your heels! Space to swing your lantern-staff.'); } }
}

// ---------- painting helpers ----------
const cam = ()=>({ x: clamp(P.x-W/2,0,Math.max(0,WORLD.w-W)), y: clamp(P.y-H/2,0,Math.max(0,WORLD.h-H)) });
function rr(x,y,w,h,r){ ctx.beginPath(); ctx.roundRect(x,y,w,h,r); }
function label(x,y,s,size=15,color='#fff8e7'){ ctx.font='600 '+size+'px Georgia'; ctx.textAlign='center';
  ctx.fillStyle='rgba(20,30,20,.55)'; const w=ctx.measureText(s).width+16; rr(x-w/2,y-size-6,w,size+13,7); ctx.fill();
  ctx.fillStyle=color; ctx.fillText(s,x,y); }

function drawGround(c){
  const g=ctx.createLinearGradient(0,0,0,H); g.addColorStop(0,'#7db35c'); g.addColorStop(.55,'#5f9448'); g.addColorStop(1,'#47763a');
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  // meadow patches + river
  ctx.fillStyle='rgba(255,240,180,.13)';
  for (let i=0;i<26;i++){ const x=((i*613)%WORLD.w)-c.x, y=((i*389)%WORLD.h)-c.y;
    ctx.beginPath(); ctx.ellipse(x,y,180,70,i,0,7); ctx.fill(); }
  ctx.strokeStyle='#5b93b8'; ctx.lineWidth=64; ctx.lineCap='round'; ctx.beginPath();
  for (let x=0;x<=WORLD.w;x+=120){ const y=2250-x*.34+Math.sin(x/420)*90; x?ctx.lineTo(x-c.x,y-c.y):ctx.moveTo(x-c.x,y-c.y); } ctx.stroke();
  ctx.strokeStyle='rgba(140,200,230,.55)'; ctx.lineWidth=18; ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,.5)'; ctx.lineWidth=3; ctx.setLineDash([26,34]); ctx.lineDashOffset=-t*36; ctx.stroke(); ctx.setLineDash([]);
  // roads
  for (const road of ROADS){ ctx.strokeStyle='#c9a86a'; ctx.lineWidth=30; ctx.beginPath();
    road.forEach(([x,y],i)=> i?ctx.lineTo(x-c.x,y-c.y):ctx.moveTo(x-c.x,y-c.y)); ctx.stroke();
    ctx.strokeStyle='rgba(120,90,50,.5)'; ctx.lineWidth=3; ctx.setLineDash([16,20]); ctx.stroke(); ctx.setLineDash([]); }
  for (const f of FLOWERS){ ctx.fillStyle=f.c; ctx.beginPath(); ctx.arc(f.x-c.x,f.y-c.y,3,0,7); ctx.fill(); }
  // grass texture + sunlit clearings (deterministic, camera-culled)
  ctx.strokeStyle='rgba(46,92,40,.35)'; ctx.lineWidth=2; ctx.beginPath();
  for(let i=0;i<900;i++){const x=(i*977)%WORLD.w-c.x,y=(i*613)%WORLD.h-c.y; if(x<-10||y<-10||x>W+10||y>H+10)continue;
    ctx.moveTo(x,y);ctx.lineTo(x+3,y-8-(i%5));ctx.moveTo(x+5,y);ctx.lineTo(x+9,y-6-(i%4));} ctx.stroke();
  const sun=ctx.createRadialGradient(W*.78,H*.12,40,W*.78,H*.12,H*.9);
  sun.addColorStop(0,'rgba(255,226,150,.30)');sun.addColorStop(1,'rgba(255,226,150,0)');
  ctx.fillStyle=sun;ctx.fillRect(0,0,W,H);
}
function drawTree(x,y,s,hue){ ctx.fillStyle='rgba(24,48,24,.28)';ctx.beginPath();ctx.ellipse(x+14*s,y+14*s,30*s,10*s,-.4,0,7);ctx.fill(); ctx.fillStyle='#6b4a2f'; ctx.fillRect(x-4*s,y-6*s,8*s,20*s);
  const cols = hue>.8?['#c97a3a','#e09a4a']:hue>.6?['#4a7a3a','#5d9248']:['#35683a','#47824a'];
  ctx.fillStyle=cols[0]; ctx.beginPath(); ctx.arc(x,y-26*s,26*s,0,7); ctx.fill();
  ctx.fillStyle=cols[1]; ctx.beginPath(); ctx.arc(x-13*s,y-14*s,18*s,0,7); ctx.arc(x+14*s,y-15*s,17*s,0,7); ctx.fill();
  ctx.fillStyle='rgba(255,240,190,.35)';ctx.beginPath();ctx.arc(x-9*s,y-36*s,13*s,0,7);ctx.fill();
  ctx.fillStyle='rgba(30,60,30,.25)';ctx.beginPath();ctx.arc(x+12*s,y-12*s,14*s,0,7);ctx.fill(); }
function drawHouse(h,c){ const x=h.x-c.x,y=h.y-c.y; ctx.fillStyle='rgba(0,0,0,.18)';
  ctx.beginPath(); ctx.ellipse(x+h.w/2,y+h.h+6,h.w/2,12,0,0,7); ctx.fill();
  ctx.fillStyle='#e8dcc0'; ctx.fillRect(x,y,h.w,h.h); ctx.fillStyle=h.roof;
  ctx.beginPath(); ctx.moveTo(x-8,y+4); ctx.lineTo(x+h.w/2,y-38); ctx.lineTo(x+h.w+8,y+4); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#5a4028'; ctx.fillRect(x+h.w/2-10,y+h.h-30,20,30);
  ctx.fillStyle='#ffd98a'; ctx.fillRect(x+12,y+16,14,14); ctx.fillRect(x+h.w-26,y+16,14,14);
  ctx.strokeStyle='rgba(90,64,40,.8)';ctx.lineWidth=3;ctx.strokeRect(x+12,y+16,14,14);ctx.strokeRect(x+h.w-26,y+16,14,14);
  ctx.fillStyle='rgba(255,255,255,.20)';ctx.beginPath();ctx.moveTo(x-8,y+4);ctx.lineTo(x+h.w/2,y-38);ctx.lineTo(x+h.w/2,y+4);ctx.fill();
  ctx.fillStyle='#8a6a4a';ctx.fillRect(x+h.w-24,y-30,12,24);ctx.fillStyle='rgba(255,255,255,.55)';
  ctx.beginPath();ctx.arc(x+h.w-18,y-40-Math.sin(t*2+x)*3,7,0,7);ctx.arc(x+h.w-12,y-54-Math.sin(t*2+x+1)*3,9,0,7);ctx.fill(); }
function drawLandmark(l,c){ const x=l.x-c.x,y=l.y-c.y; if(x<-220||y<-260||x>W+220||y>H+220)return;
  ctx.save(); ctx.translate(x,y);
  if(l.kind==='mill'){ ctx.fillStyle='#d8c8a8'; ctx.fillRect(-26,-90,52,90); ctx.fillStyle='#8a5a3a';
    ctx.beginPath();ctx.moveTo(-34,-88);ctx.lineTo(0,-126);ctx.lineTo(34,-88);ctx.fill();
    ctx.strokeStyle='#f0e6cc';ctx.lineWidth=7; for(let i=0;i<4;i++){const a=t*.5+i*Math.PI/2;
      ctx.beginPath();ctx.moveTo(0,-104);ctx.lineTo(Math.cos(a)*58,-104+Math.sin(a)*58);ctx.stroke();} }
  else if(l.kind==='tower'||l.kind==='lighthouse'){ const tall=l.kind==='lighthouse'?190:150;
    for(let i=0;i<5;i++){ ctx.fillStyle=i%2?'#e8e0d0':'#b8574d'; ctx.fillRect(-24+i*2,-tall+i*(tall/5),48-i*4,tall/5); }
    ctx.fillStyle='#3a3a44'; ctx.fillRect(-28,-tall-16,56,18);
    const glow=.6+.4*Math.sin(t*2); const gr=ctx.createRadialGradient(0,-tall-6,4,0,-tall-6,90*glow);
    gr.addColorStop(0,'rgba(255,220,140,.85)'); gr.addColorStop(1,'rgba(255,220,140,0)');
    ctx.fillStyle=gr; ctx.beginPath();ctx.arc(0,-tall-6,90*glow,0,7);ctx.fill(); }
  else if(l.kind==='ruins'){ ctx.fillStyle='#9a958a';
    for(let i=0;i<5;i++){const hgt=[70,110,52,96,64][i];ctx.fillRect(-90+i*42,-hgt,26,hgt);}
    ctx.fillRect(-96,-118,190,16); }
  else if(l.kind==='shrine'){ ctx.fillStyle='#7a8a7a'; ctx.fillRect(-60,-14,120,14);
    ctx.fillStyle='#a34a3a'; ctx.fillRect(-52,-86,12,72); ctx.fillRect(40,-86,12,72); ctx.fillRect(-68,-100,136,16); }
  else if(l.kind==='orchard'){ for(let i=0;i<7;i++) drawTree(-90+(i%4)*58,-30+Math.floor(i/4)*66,1.05,.85); }
  ctx.restore(); label(x,y+26,l.name,15); }
function drawBeacon(b,c){ const x=b.x-c.x,y=b.y-c.y; ctx.fillStyle='#6a6a72';
  ctx.beginPath();ctx.moveTo(x-20,y);ctx.lineTo(x-10,y-64);ctx.lineTo(x+10,y-64);ctx.lineTo(x+20,y);ctx.fill();
  ctx.fillStyle='#3a3a44'; ctx.fillRect(x-16,y-78,32,16);
  if(b.lit){ const f=1+.18*Math.sin(t*9+b.x); const gr=ctx.createRadialGradient(x,y-86,4,x,y-86,110);
    gr.addColorStop(0,'rgba(255,190,90,.95)');gr.addColorStop(1,'rgba(255,140,40,0)');
    ctx.fillStyle=gr;ctx.beginPath();ctx.arc(x,y-86,110,0,7);ctx.fill();
    ctx.fillStyle='#ffb84d';ctx.beginPath();ctx.ellipse(x,y-88,13*f,24*f,0,0,7);ctx.fill();
    ctx.fillStyle='#fff0c0';ctx.beginPath();ctx.ellipse(x,y-84,6*f,13*f,0,0,7);ctx.fill(); }
  else { ctx.fillStyle='rgba(255,255,255,.75)'; ctx.font='700 20px Georgia'; ctx.textAlign='center';
    ctx.fillText('◇',x,y-92+Math.sin(t*2+b.x)*4); } }
function drawFigure(x,y,dir,walk,color,riding){ const bob=Math.abs(Math.sin(walk))*3;
  ctx.fillStyle='rgba(0,0,0,.22)';ctx.beginPath();ctx.ellipse(x,y+4,16,6,0,0,7);ctx.fill();
  if(riding){ ctx.fillStyle='#7a5230'; ctx.beginPath();ctx.ellipse(x,y-26,34,16,0,0,7);ctx.fill();
    ctx.beginPath();ctx.ellipse(x+dir*36,y-40,15,10,dir*.5,0,7);ctx.fill();
    ctx.strokeStyle='#5f3f24';ctx.lineWidth=6; for(const s of[-1,1]){ctx.beginPath();
      ctx.moveTo(x+s*22,y-14);ctx.lineTo(x+s*22+Math.sin(walk+s*3)*10,y+6);ctx.stroke();}
    ctx.fillStyle='#3a2a1a';ctx.fillRect(x-dir*38,y-40,7,26);
    ctx.fillStyle='#a34a3a';rr(x-16,y-44,32,14,5);ctx.fill();ctx.fillStyle='#3a2a1a';
    ctx.beginPath();ctx.ellipse(x+dir*26,y-48,14,7,dir*.7,0,7);ctx.fill(); }
  if(color==='#00000000')return;
  const by=y-(riding?44:0)-bob;
  ctx.strokeStyle='#3c4a5a';ctx.lineWidth=7;ctx.lineCap='round';
  if(!riding)for(const s of[-1,1]){ctx.beginPath();ctx.moveTo(x,by-16);ctx.lineTo(x+Math.sin(walk)*11*s,by+2);ctx.stroke();}
  ctx.fillStyle=color; rr(x-11,by-44,22,30,8); ctx.fill();
  ctx.fillStyle='rgba(0,0,0,.18)';ctx.beginPath();ctx.moveTo(x-dir*10,by-42);ctx.lineTo(x-dir*22,by-6+Math.sin(walk)*3);ctx.lineTo(x-dir*4,by-12);ctx.fill();
  ctx.fillStyle='#e8b84d';ctx.fillRect(x-10,by-46,20,6);
  ctx.fillStyle='#f0c8a0'; ctx.beginPath();ctx.arc(x,by-54,10,0,7);ctx.fill();
  ctx.fillStyle='#b8574d'; ctx.beginPath();ctx.arc(x,by-58,11,Math.PI,0);ctx.fill(); ctx.fillRect(x-11,by-58,22,4);
  ctx.strokeStyle='#8a6a3a';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(x+dir*10,by-36);
  const sw=P.swing>0?Math.sin((.28-P.swing)/.28*Math.PI)*26:0;
  ctx.lineTo(x+dir*(20+sw),by-14-sw*.6);ctx.stroke();
  ctx.fillStyle='#ffd98a';ctx.beginPath();ctx.arc(x+dir*(20+sw),by-14-sw*.6,5,0,7);ctx.fill(); }
function drawWolf(w,c){ if(w.dead)return; const x=w.x-c.x,y=w.y-c.y;
  ctx.fillStyle='rgba(0,0,0,.2)';ctx.beginPath();ctx.ellipse(x,y+4,20,6,0,0,7);ctx.fill();
  ctx.fillStyle='#5a5f6a';ctx.beginPath();ctx.ellipse(x,y-14,24,12,0,0,7);ctx.fill();
  ctx.beginPath();ctx.ellipse(x+24,y-20,11,8,0,0,7);ctx.fill();
  ctx.fillStyle='#434854';ctx.beginPath();ctx.moveTo(x-22,y-18);ctx.lineTo(x-36,y-8);ctx.lineTo(x-20,y-8);ctx.fill();
  ctx.fillStyle='#e84d4d';ctx.beginPath();ctx.arc(x+27,y-22,2.4,0,7);ctx.fill(); }

function drawMap(big){ const mw=big?Math.min(W*.82,860):240, mh=mw*WORLD.h/WORLD.w;
  const x0=big?(W-mw)/2:W-mw-18, y0=big?(H-mh)/2:18, sx=mw/WORLD.w, sy=mh/WORLD.h;
  ctx.fillStyle='rgba(24,36,26,.88)'; rr(x0-8,y0-8,mw+16,mh+16,14); ctx.fill();
  const mg=ctx.createLinearGradient(x0,y0,x0,y0+mh);mg.addColorStop(0,'#a8c47e');mg.addColorStop(1,'#7fa45e');ctx.fillStyle=mg; rr(x0,y0,mw,mh,9); ctx.fill(); ctx.strokeStyle='#e8d9a8';ctx.lineWidth=big?4:2;ctx.stroke();
  ctx.strokeStyle='#5b93b8';ctx.lineWidth=big?10:5;ctx.beginPath();
  for(let x=0;x<=WORLD.w;x+=160){const y=2250-x*.34+Math.sin(x/420)*90; x?ctx.lineTo(x0+x*sx,y0+y*sy):ctx.moveTo(x0+x*sx,y0+y*sy);}ctx.stroke();
  ctx.strokeStyle='#d8bc82';ctx.lineWidth=big?6:3;
  for(const road of ROADS){ctx.beginPath();road.forEach(([x,y],i)=>i?ctx.lineTo(x0+x*sx,y0+y*sy):ctx.moveTo(x0+x*sx,y0+y*sy));ctx.stroke();}
  const nb=nextBeacon();
  if(nb&&(mode==='play')){ ctx.strokeStyle='#ffd24d';ctx.lineWidth=big?5:3;ctx.setLineDash([10,8]);
    ctx.beginPath();ctx.moveTo(x0+P.x*sx,y0+P.y*sy);
    ctx.quadraticCurveTo(x0+(P.x+nb.x)/2*sx,y0+Math.min(P.y,nb.y)*sy-24,x0+nb.x*sx,y0+nb.y*sy);ctx.stroke();ctx.setLineDash([]); }
  for(const l of LANDMARKS){ ctx.fillStyle='#fff3d0';ctx.beginPath();ctx.arc(x0+l.x*sx,y0+l.y*sy,big?5:3,0,7);ctx.fill();
    if(big)label(x0+l.x*sx,y0+l.y*sy-10,l.name,13); }
  for(const b of BEACONS){ ctx.fillStyle=b.lit?'#ffb84d':'#888'; ctx.font=(big?20:13)+'px Georgia';ctx.textAlign='center';
    ctx.fillText(b.lit?'◆':'◇',x0+b.x*sx,y0+b.y*sy+5); }
  ctx.fillStyle='#e84d4d';ctx.beginPath();ctx.arc(x0+P.x*sx,y0+P.y*sy,big?7:4.5,0,7);ctx.fill();
  ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
  if(big)label(W/2,y0+mh+42,'Map of Emberfall Vale — gold thread: your route · M to close',16); }

function drawHUD(){ const lit=BEACONS.filter(b=>b.lit).length, nb=nextBeacon();
  ctx.fillStyle='rgba(18,30,20,.86)'; rr(16,16,360,118,14); ctx.fill(); ctx.strokeStyle='rgba(255,217,138,.55)';ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle='#ffd98a';ctx.font='700 21px Georgia';ctx.textAlign='left';
  ctx.fillText('Emberfall Vale',34,46);
  ctx.fillStyle='#fff8e7';ctx.font='16px Georgia';
  ctx.fillText('Task: relight the beacons  '+lit+' / 5',34,74);
  ctx.fillText(nb?('Route → '+nb.name+'  ·  '+Math.round(dist(P,nb)/10)+' paces'):'All beacons lit!',34,98);
  ctx.fillText('◆ ember shards: '+P.shards+'    ♥ '+P.hp+(P.riding?'    riding Bramble':''),34,122);
  // compass
  ctx.fillStyle='rgba(20,32,22,.82)'; rr(W/2-110,16,220,40,20); ctx.fill();
  ctx.fillStyle='#fff8e7';ctx.font='700 16px Georgia';ctx.textAlign='center';
  ctx.fillText('W   ·   N   ·   E',W/2,42);
  if(nb){ const a=Math.atan2(nb.y-P.y,nb.x-P.x);
    ctx.save();ctx.translate(W/2,36);ctx.rotate(a);ctx.fillStyle='#ffd24d';
    ctx.beginPath();ctx.moveTo(86,0);ctx.lineTo(72,-6);ctx.lineTo(72,6);ctx.fill();ctx.restore(); }
  ctx.fillStyle='rgba(20,32,22,.75)'; rr(16,H-46,560,32,10); ctx.fill();
  ctx.fillStyle='#e8f0dc';ctx.font='14px Georgia';ctx.textAlign='left';
  ctx.fillText('WASD move · Shift run/gallop · F ride · E talk / light · Space swing · M map',28,H-25);
  if(msgT>0){ ctx.fillStyle='rgba(26,20,14,.88)'; const w=Math.min(W-80,760);
    rr((W-w)/2,H-118,w,52,13);ctx.fill(); ctx.fillStyle='#fff3d0';ctx.font='17px Georgia';ctx.textAlign='center';
    ctx.fillText(msg,W/2,H-86,w-30); } }

function draw(){ const c=cam(); drawGround(c);
  const ents=[];
  for(const h of HOUSES)ents.push({y:h.y+h.h,f:()=>drawHouse(h,c)});
  for(const tr of TREES)if(tr.x>c.x-80&&tr.x<c.x+W+80&&tr.y>c.y-80&&tr.y<c.y+H+80)ents.push({y:tr.y,f:()=>drawTree(tr.x-c.x,tr.y-c.y,tr.s,tr.hue)});
  for(const r of ROCKS)ents.push({y:r.y,f:()=>{ctx.fillStyle='#8f948e';ctx.beginPath();ctx.ellipse(r.x-c.x,r.y-c.y,18*r.s,12*r.s,0,0,7);ctx.fill();}});
  for(const l of LANDMARKS)ents.push({y:l.y,f:()=>drawLandmark(l,c)});
  for(const b of BEACONS)ents.push({y:b.y,f:()=>drawBeacon(b,c)});
  for(const n of NPCS)ents.push({y:n.y,f:()=>{drawFigure(n.x-c.x,n.y-c.y,1,0,n.color,false);label(n.x-c.x,n.y-c.y-84,n.name,13);}});
  for(const w of WOLVES)ents.push({y:w.y,f:()=>drawWolf(w,c)});
  if(!P.riding)ents.push({y:horse.y,f:()=>drawFigure(horse.x-c.x,horse.y-c.y,horse.dir,0,'#00000000',true)});
  ents.push({y:P.y,f:()=>drawFigure(P.x-c.x,P.y-c.y,P.dir,P.walk,'#2e6e5e',P.riding)});
  ents.sort((a,b)=>a.y-b.y).forEach(e=>e.f());
  for(const s of SHARDS)if(!s.got){const x=s.x-c.x,y=s.y-c.y+Math.sin(t*3+s.ph)*5;
    const gr=ctx.createRadialGradient(x,y,2,x,y,34);gr.addColorStop(0,'rgba(255,190,90,.9)');gr.addColorStop(1,'rgba(255,140,40,0)');
    ctx.fillStyle=gr;ctx.beginPath();ctx.arc(x,y,34,0,7);ctx.fill();
    ctx.fillStyle='#ffb84d';ctx.save();ctx.translate(x,y);ctx.rotate(t*2+s.ph);ctx.fillRect(-6,-6,12,12);ctx.restore();}
  // golden route in world
  const nb=nextBeacon();
  if(nb&&mode==='play'){ ctx.strokeStyle='rgba(255,210,77,.75)';ctx.lineWidth=4;ctx.setLineDash([4,16]);ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(P.x-c.x,P.y-c.y-10);ctx.lineTo(nb.x-c.x,nb.y-c.y-70);ctx.stroke();ctx.setLineDash([]); }
  for(let i=0;i<36;i++){const x=(i*331+t*22)%W,y=(i*197+Math.sin(t+i)*26)%H;
    ctx.fillStyle='rgba(255,230,160,'+(.25+.3*Math.sin(t*3+i))+')';ctx.beginPath();ctx.arc(x,y,2.2,0,7);ctx.fill();}
  // day tint + vignette
  const night=Math.max(0,Math.sin((dayT-.72)*Math.PI*2))*.32;
  if(night>0){ctx.fillStyle='rgba(18,24,64,'+night+')';ctx.fillRect(0,0,W,H);}
  const vg=ctx.createRadialGradient(W/2,H/2,H*.42,W/2,H/2,H*.95);
  vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(10,18,12,.38)');
  ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
  // pixel dither grain
  ctx.fillStyle='rgba(20,40,20,.06)'; for(let x=0;x<W;x+=4)for(let y=(x/4%2)*4;y<H;y+=8)ctx.fillRect(x,y,2,2);
  if(mode==='play'||mode==='end'){ drawHUD(); drawMap(mapOpen); }
  if(mode==='title'){ ctx.fillStyle='rgba(14,24,18,.55)';ctx.fillRect(0,0,W,H);
    ctx.textAlign='center';ctx.fillStyle='#ffd98a';ctx.font='700 74px Georgia';
    ctx.fillText('EMBERFALL VALE',W/2,H*.36);
    ctx.fillStyle='#fff8e7';ctx.font='22px Georgia';
    ctx.fillText('An open-world errand: cross the vale, ride Bramble, relight five beacons.',W/2,H*.36+48);
    ctx.font='18px Georgia';ctx.fillText('WASD move · F ride · E talk / light · M map · Space swing',W/2,H*.36+88);
    ctx.fillStyle='#ffd24d';ctx.font='700 24px Georgia';
    ctx.fillText('— press Enter to set out —',W/2,H*.36+140); }
  if(mode==='end'){ ctx.fillStyle='rgba(14,24,18,.62)';ctx.fillRect(0,0,W,H);
    ctx.textAlign='center';ctx.fillStyle='#ffd98a';ctx.font='700 58px Georgia';
    ctx.fillText('THE VALE IS LIT',W/2,H*.4);
    ctx.fillStyle='#fff8e7';ctx.font='22px Georgia';
    ctx.fillText('Five beacons burn from mill to lighthouse. The roads are safe tonight.',W/2,H*.4+52);
    ctx.fillText('Time on the road: '+Math.round(t-startT)+' seconds · shards to spare: '+P.shards,W/2,H*.4+92); }
}

// screenshot poses (?shot=1..4) — real renders of the game's own code
const shot=new URLSearchParams(location.search).get('shot');
if(shot){ mode='play'; startT=0;
  if(shot==='1'){ P.x=880;P.y=1900;P.dir=1;BEACONS[0].lit=false; }
  if(shot==='2'){ P.x=1500;P.y=1300;P.riding=true;horse.x=P.x;horse.y=P.y;P.shards=2;BEACONS[0].lit=true; }
  if(shot==='3'){ P.x=2650;P.y=1000;mapOpen=true;P.shards=1;BEACONS[0].lit=BEACONS[1].lit=true; }
  if(shot==='4'){ P.x=3120;P.y=520;P.shards=3;BEACONS.forEach((b,i)=>b.lit=i<4); }
  say(shot==='3'?'The gold thread marks your route across the vale.':'Follow the gold route to the next beacon.');
}
let last=performance.now();
function frame(now){ const dt=Math.min(.05,(now-last)/1000); last=now; update(dt); draw(); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
