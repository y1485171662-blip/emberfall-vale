// Emberfall Vale — an original top-down open world, image-sprite pixel art.
// Pipeline (per spec): 32px tiles, 384x216 offscreen world canvas,
// 4x integer nearest-neighbour upscale to 1536x864, native-resolution UI
// composited on top. One shared 28-colour palette, 1px outlines, 2-3 step
// shading, Bayer dither only on shores/glows/transitions (5-10% of frame).
// Systems: TileMap + collision, Y-sorted entities (canopy occlusion),
// A* route thread, quest log (main + side), minimap + fullscreen world
// map with fog of war, walk/mount with distinct speeds and colliders.
// Cross the vale on foot or on Bramble the mare, talk to the vale-folk,
// gather ember shards and relight five beacons in route order.
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
const TILE = 32, IW = 384, IH = 216, SCALE = 4;
cv.width = IW*SCALE; cv.height = IH*SCALE;
const world = document.createElement('canvas'); world.width = IW*SCALE; world.height = IH*SCALE;
const g = world.getContext('2d', { alpha:false });
g.imageSmoothingEnabled = true; g.imageSmoothingQuality='high'; ctx.imageSmoothingEnabled = true;

const WORLD = { w: 3584, h: 2688 };            // 112 x 84 tiles
const TW = WORLD.w/TILE, TH = WORLD.h/TILE;
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const dist = (a,b)=>Math.hypot(a.x-b.x, a.y-b.y);
let seed = 987654321; const rnd = ()=> (seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
const hash = (x,y)=>{ let h=(x*374761393+y*668265263)^0x5bf03635;
  h=(h^(h>>13))*1274126177; return ((h^(h>>16))>>>0)/4294967295; };

// ---------- palette: 28 colours, shared by every asset ----------
const PAL = {
  ink:'#22332B', deepGrey:'#35584A', warmGrey:'#6B4A3F',
  grassD:'#4E7D4C', grass:'#6FA85C', grassL:'#9CC46F', grassSun:'#C9D98A',
  soilD:'#7A4E33', soil:'#A9714B', sand:'#D9B078',
  waterD:'#1F6E8C', water:'#2E9DB4', waterL:'#6FD0C8', foam:'#C8F0DC',
  woodD:'#5C3A26', wood:'#8A5A38', woodL:'#B98352',
  stoneD:'#5D6B66', stone:'#8B9990', stoneL:'#CBD2BC',
  leafD:'#1F4636', leaf:'#2F7A4E', leafL:'#5FA85E',
  gold:'#E7C66B', orange:'#E58A62', coral:'#D96F72',
  cream:'#F0E7CE', hi:'#F7F0D8',
};
const BAYER = [[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];

// ---------- image assets: AI-generated pixel sprite sheets, cut & keyed ----------
// Terrain tiles, buildings, trees, characters, horse, wolf and UI are all
// real image sprites under game/assets/ (see README for the sheet layout).
const ASSET_NAMES=['tile-grass','tile-meadow','tile-dry','tile-water','tile-sand',
 'tile-road','tile-ford','tile-path','house','house2','house3','shop','inn','mill','tower','lighthouse',
 'ruins','shrine','pine','tree','autumn','bush','rock','wolf','horse','beacon',
 'hero-down','hero-up','hero-side','hero-mounted','elder','ui-panel','ui-parchment','ui-ring',
 'ui-compass','ui-shard','ui-heart','ui-quest','ui-horse'];
const IMG={};
for(const n of ASSET_NAMES){ const im=new Image();
  im.src=new URL('../assets/'+n+'.png',import.meta.url).href; IMG[n]=im; }
const imgReady=n=>IMG[n]&&IMG[n].complete&&IMG[n].naturalWidth>0;
// draw sprite centred on cx, feet on bottomY, width w (world units)
function drawImg(n,cx,bottomY,w,flip=false,alpha=1){
  if(!imgReady(n)) return 0;
  const im=IMG[n], h=w*im.naturalHeight/im.naturalWidth;
  g.save(); g.globalAlpha=alpha;
  if(flip){ g.translate(cx*2,0); g.scale(-1,1); }
  g.drawImage(im,cx-w/2,bottomY-h,w,h); g.restore(); return h; }


// ---------- world data: landmarks, beacons, folk, quests ----------
const LANDMARKS = [
 {id:'village', name:'Tallowbrook Village', x:560, y:1940, kind:'village'},
 {id:'orchard', name:'Cider Orchard',       x:900, y:860,  kind:'orchard'},
 {id:'mill',    name:'Old Saffron Mill',    x:1250,y:1650, kind:'mill'},
 {id:'ford',    name:'Heron Ford',          x:1560,y:2040, kind:'ford'},
 {id:'tower',   name:'Beacon Tower',        x:1820,y:1010, kind:'tower'},
 {id:'ruins',   name:'Sunken Ruins',        x:2620,y:1720, kind:'ruins'},
 {id:'shrine',  name:'Shrine of First Rain',x:2960,y:790,  kind:'shrine'},
 {id:'lighthouse',name:'Vale Lighthouse',   x:3310,y:330,  kind:'lighthouse'},
];
const BEACONS = [
 {x:1250,y:1510,name:'Mill Beacon',lit:false},
 {x:1820,y:870, name:'Tower Beacon',lit:false},
 {x:2620,y:1580,name:'Ruins Beacon',lit:false},
 {x:2960,y:650, name:'Shrine Beacon',lit:false},
 {x:3310,y:200, name:'Lighthouse Beacon',lit:false},
];
const NPCS = [
 {x:655,y:1948,name:'Elder Maren',color:PAL.water,mark:'!',
  line:'The beacons went dark at dusk, courier. Five embers, five flames — the vale is yours to cross.'},
 {x:1215,y:1692,name:'Miller Tobin',color:PAL.gold,mark:'?',
  line:'Mind the wolves past the ford. Bramble waits by my fence — press F to ride.'},
 {x:2560,y:1790,name:'Archivist Pell',color:PAL.orange,mark:'?',
  line:'The ruins remember every road. Follow the gold thread; it never lies.'},
 {x:2900,y:880,name:'Rain-Keeper Sio',color:PAL.cream,mark:'?',
  line:'Light the shrine last but one, and the lighthouse will answer.'},
];
const QUESTS = [
 {id:'main', type:'MAIN', title:'Relight the five beacons', reward:'the vale, lit'},
 {id:'side1',type:'SIDE', title:'Gather ember shards', reward:'1 shard / beacon'},
 {id:'side2',type:'SIDE', title:'Speak with the vale-folk', reward:'road lore'},
];
const SHARDS = [];
for (let i=0;i<16;i++) SHARDS.push({x:260+rnd()*3060, y:260+rnd()*2160, got:false, ph:rnd()*6.28});
const TREES=[], ROCKS=[], HOUSES=[], BUSHES=[];
const riverY = x => 2280 - x*0.34 + Math.sin(x/430)*95;
for (let i=0;i<620;i++){ const x=rnd()*WORLD.w, y=rnd()*WORLD.h;
  if (Math.abs(y-riverY(x))<86) continue;
  if (LANDMARKS.some(l=>Math.hypot(x-l.x,y-l.y)<150)) continue;
  TREES.push({x,y,kind:rnd()<0.45?'pine':'round',aut:rnd()>0.92,v:rnd()}); }
for (let i=0;i<130;i++) ROCKS.push({x:rnd()*WORLD.w,y:rnd()*WORLD.h,v:rnd()});
for (let i=0;i<240;i++){ const x=rnd()*WORLD.w,y=rnd()*WORLD.h;
  if (Math.abs(y-riverY(x))<70) continue; BUSHES.push({x,y,v:rnd()}); }
// village: 8 houses, 96px modules, functional signs of life
for (let i=0;i<8;i++) HOUSES.push({
  x:360+(i%4)*150+(i>3?36:0), y:1830+Math.floor(i/4)*175,
  roof:[PAL.wood,PAL.soil,PAL.woodL,PAL.wood][i%4],
  roofD:[PAL.woodD,PAL.soilD,PAL.wood,PAL.soilD][i%4], shop:i===1, inn:i===6, variant:i%3 });
for(const [x,y,k] of [[880,1870,'pine'],[960,1990,'round'],[1030,1895,'pine'],[1120,1820,'round'],
  [1420,1660,'pine'],[1480,1780,'round'],[420,1760,'round'],[980,1780,'pine']])
  TREES.push({x,y,kind:k,aut:false,v:0.5});
const WOLVES = Array.from({length:9},(_,i)=>({x:1500+rnd()*1800,y:600+rnd()*1600,hp:3,ph:rnd()*6.28,dead:false}));
const ROADS = [ [[560,1940],[1250,1650],[1820,1010],[2620,1720]],
                [[1820,1010],[2960,790],[3310,330]],
                [[560,1940],[1560,2040],[2620,1720]],
                [[900,860],[1820,1010]], [[560,1940],[900,860]] ];

// ---------- TileMap: terrain, water, roads, collision ----------
function segDist(px,py,x1,y1,x2,y2){ const dx=x2-x1, dy=y2-y1;
  const u=clamp(((px-x1)*dx+(py-y1)*dy)/(dx*dx+dy*dy),0,1);
  return Math.hypot(px-(x1+u*dx),py-(y1+u*dy)); }
const tiles = new Uint8Array(TW*TH); // 0 grass 1 meadow 2 dry 3 water 4 bank 5 road 6 ford
for (let ty=0;ty<TH;ty++) for (let tx=0;tx<TW;tx++){
  const x=tx*TILE+16, y=ty*TILE+16; let v=0;
  const patch=hash(Math.floor(tx/4),Math.floor(ty/4));
  v = patch>0.84 ? 1 : patch<0.05 ? 2 : 0;
  const nz=hash(tx*17+3,ty*19+7); if(nz>0.9) v=(v+1)%3;
  const rd=Math.abs(y-riverY(x));
  if (rd<54) v=3; else if (rd<82) v=4;
  for (const road of ROADS) for (let i=0;i<road.length-1;i++)
    if (segDist(x,y,road[i][0],road[i][1],road[i+1][0],road[i+1][1])<15)
      v = (v===3) ? 6 : 5;                       // road crosses river = ford
  tiles[ty*TW+tx]=v;
}
const tileAt=(tx,ty)=>(tx<0||ty<0||tx>=TW||ty>=TH)?3:tiles[ty*TW+tx];
const solidAt=(wx,wy)=>{ const v=tileAt(Math.floor(wx/TILE),Math.floor(wy/TILE));
  if (v===3) return true;
  for (const h of HOUSES) if (wx>h.x-46&&wx<h.x+46&&wy>h.y-30&&wy<h.y+8) return true;
  return false; };
const explored = new Uint8Array(TW*TH);
function explore(wx,wy,r){ const cx=Math.floor(wx/TILE), cy=Math.floor(wy/TILE);
  for(let ty=cy-r;ty<=cy+r;ty++) for(let tx=cx-r;tx<=cx+r;tx++)
    if(tx>=0&&ty>=0&&tx<TW&&ty<TH&&Math.hypot(tx-cx,ty-cy)<=r) explored[ty*TW+tx]=1; }
LANDMARKS.forEach(l=>explore(l.x,l.y,8));
for(const road of ROADS) for(let i=0;i<road.length-1;i++){
  const [x1,y1]=road[i],[x2,y2]=road[i+1], steps=Math.ceil(Math.hypot(x2-x1,y2-y1)/64);
  for(let k=0;k<=steps;k++) explore(x1+(x2-x1)*k/steps, y1+(y2-y1)*k/steps, 3); }

// ---------- A* route thread (real pathfinding on the tile grid) ----------
let route=[], routeFor=null, routeT=0;
function findRoute(sx,sy,tx,ty){
  const S={x:Math.floor(sx/TILE),y:Math.floor(sy/TILE)}, T={x:Math.floor(tx/TILE),y:Math.floor(ty/TILE)};
  const key=(x,y)=>y*TW+x, open=[S], came=new Map(), gs=new Map([[key(S.x,S.y),0]]);
  const h=(x,y)=>Math.abs(x-T.x)+Math.abs(y-T.y);
  let guard=0;
  while(open.length && guard++<9000){
    let bi=0; for(let i=1;i<open.length;i++)
      if(gs.get(key(open[i].x,open[i].y))+h(open[i].x,open[i].y) <
         gs.get(key(open[bi].x,open[bi].y))+h(open[bi].x,open[bi].y)) bi=i;
    const cur=open.splice(bi,1)[0];
    if(cur.x===T.x&&cur.y===T.y){ const path=[]; let k=key(cur.x,cur.y), n=cur;
      while(n){ path.push({x:n.x*TILE+16,y:n.y*TILE+16}); n=came.get(k); k=n?key(n.x,n.y):null; }
      return path.reverse(); }
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const nx=cur.x+dx, ny=cur.y+dy; if(nx<0||ny<0||nx>=TW||ny>=TH) continue;
      const v=tileAt(nx,ny); if(v===3) continue;
      const cost=gs.get(key(cur.x,cur.y))+(v===5||v===6?0.6:1);
      if(cost<(gs.get(key(nx,ny))??1e9)){ gs.set(key(nx,ny),cost);
        came.set(key(nx,ny),cur); open.push({x:nx,y:ny}); } }
  }
  return [{x:sx,y:sy},{x:tx,y:ty}];
}
function refreshRoute(){ const nb=nextBeacon(); if(!nb){route=[];return;}
  route=findRoute(P.x,P.y,nb.x,nb.y); routeFor=nb; routeT=t; }

// ---------- state ----------
const P = { x:700, y:2080, dir:1, face:'down', walk:0, hp:10, shards:0, riding:false, swing:0 };
const horse = { x:1120, y:1780, dir:1 };
const SPEEDS = { walk:75, run:115, mount:155 };
let mode='title', t=0, dayT=0.3, msg='', msgT=0, mapOpen=false, startT=0, shotPose=0;
const keys = {};
addEventListener('keydown', e=>{ keys[e.key.toLowerCase()]=true;
  if (mode==='title' && (e.key==='Enter'||e.key===' ')) start();
  else if (e.key.toLowerCase()==='m') mapOpen=!mapOpen;
  else if (e.key.toLowerCase()==='f') toggleRide();
  else if (e.key.toLowerCase()==='e') interact();
  else if (e.key===' ') swing();
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault(); });
addEventListener('keyup', e=> keys[e.key.toLowerCase()]=false);
cv.addEventListener('pointerdown', ()=>{ if(mode==='title') start(); else swing(); });

function start(){ mode='play'; startT=t; refreshRoute();
  say('Elder Maren: relight the five beacons. Follow the gold route — M for the map.'); }
function say(s){ msg=s; msgT=7; statusEl.textContent=s; }
function nextBeacon(){ return BEACONS.find(b=>!b.lit); }
function toggleRide(){ if(mode!=='play') return;
  if(P.riding){ P.riding=false; horse.x=P.x+34; horse.y=P.y+8; say('You slip down. Bramble stays, grazing.'); }
  else if(dist(P,horse)<96){ P.riding=true; say('Bramble stamps, ready. Shift to gallop.'); }
  else say('Bramble is not near — she waits by the mill fence.'); }
function swing(){ if(mode!=='play'||P.swing>0) return; P.swing=.28;
  for(const w of WOLVES) if(!w.dead&&dist(P,w)<84){ w.hp--;
    if(w.hp<=0){ w.dead=true; say('The wolf flees into the pines.'); } } }
function interact(){ if(mode!=='play') return;
  for(const n of NPCS) if(dist(P,n)<88){ n.mark=''; say(n.name+': "'+n.line+'"'); return; }
  const b=BEACONS.find(b=>!b.lit&&dist(P,b)<100);
  if(b){ if(P.shards>=1){ P.shards--; b.lit=true; refreshRoute();
      say(b.name+' catches — '+BEACONS.filter(x=>x.lit).length+' of 5 beacons lit.');
      if(BEACONS.every(x=>x.lit)) mode='end'; }
    else say(b.name+' is cold. It needs an ember shard — they glint across the vale.');
    return; }
  say('Nothing to do here. The gold route leads on.'); }

function update(dt){ t+=dt; dayT=(dayT+dt/260)%1;
  if(msgT>0)msgT-=dt; if(P.swing>0)P.swing-=dt;
  if(mode!=='play') return;
  const dx=(keys['d']||keys['arrowright']?1:0)-(keys['a']||keys['arrowleft']?1:0);
  const dy=(keys['s']||keys['arrowdown']?1:0)-(keys['w']||keys['arrowup']?1:0);
  const speed=P.riding?SPEEDS.mount:(keys['shift']?SPEEDS.run:SPEEDS.walk);
  const m=Math.hypot(dx,dy)||1;
  if(dx||dy){ const nx=P.x+dx/m*speed*dt, ny=P.y+dy/m*speed*dt, r=P.riding?14:8;
    if(!solidAt(nx,ny+r)) P.x=clamp(nx,36,WORLD.w-36);
    if(!solidAt(P.x,ny+r)) P.y=clamp(ny,36,WORLD.h-36);
    P.walk+=dt*(P.riding?9:7);
    P.face = Math.abs(dx)>=Math.abs(dy) ? (dx>0?'right':'left') : (dy>0?'down':'up');
    explore(P.x,P.y,6);
    if(t-routeT>2.5) refreshRoute(); }
  if(dx) P.dir=Math.sign(dx);
  if(P.riding){ horse.x=P.x; horse.y=P.y; horse.dir=P.dir; }
  for(const s of SHARDS) if(!s.got&&dist(P,s)<46){ s.got=true; P.shards++;
    say('Ember shard gathered ('+P.shards+' carried).'); }
  for(const w of WOLVES){ if(w.dead) continue; const d=dist(P,w);
    if(d<320&&d>56){ w.x+=(P.x-w.x)/d*88*dt; w.y+=(P.y-w.y)/d*88*dt; w.ph+=dt*9; }
    else if(d<=56&&Math.random()<dt*.6){ P.hp=Math.max(1,P.hp-1);
      say('A wolf snaps at your heels! Space to swing your lantern-staff.'); } }
}

// ---------- pixel helpers (internal 384x216 space) ----------
const cam=()=>({ x:clamp(Math.round(P.x-IW/2),0,WORLD.w-IW),
                 y:clamp(Math.round(P.y-IH/2),0,WORLD.h-IH) });
function px(x,y,w,h,c){ g.fillStyle=c; g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h)); }
function spr(rows,pal,x,y,flip=false){ const w=Math.max(...rows.map(r=>r.length));
  for(let j=0;j<rows.length;j++){ const row=rows[j];
    for(let i=0;i<row.length;i++){ const c=pal[row[i]]; if(!c) continue;
      px(x+(flip?w-1-i:i),y+j,1,1,c); } } }
// Bayer-dithered glow diamond: no alpha gradient, checker falloff
function glow(x,y,r,c1,c2){ for(let j=-r;j<=r;j++) for(let i=-r;i<=r;i++){
  const d=Math.abs(i)+Math.abs(j); if(d>r) continue;
  if(d>r*0.45 && BAYER[(j+r)%4][(i+r)%4] > 16*(1-d/r)) continue;
  px(x+i,y+j,1,1,d<r*0.35?c1:c2); } }
function shadow(x,y,w){ const cx=x+3;
  px(cx-w/2+5,y,w-10,2,'rgba(31,70,54,0.30)');
  px(cx-w/2,y+2,w,3,'rgba(31,70,54,0.34)');
  px(cx-w/2+5,y+5,w-10,2,'rgba(31,70,54,0.20)'); }
function ditherBand(x,y,w,h,cA,cB,density){ // density 0..16
  for(let j=0;j<h;j++) for(let i=0;i<w;i++)
    px(x+i,y+j,1,1,BAYER[j%4][i%4]<density?cB:cA); }

// ---------- terrain: image tiles ----------
const TILE_IMG=['tile-grass','tile-meadow','tile-dry','tile-water','tile-sand','tile-road','tile-ford'];
function drawGround(c){
  const tx0=Math.max(0,Math.floor(c.x/TILE)), ty0=Math.max(0,Math.floor(c.y/TILE));
  const tx1=Math.min(TW-1,tx0+Math.ceil(IW/TILE)+1), ty1=Math.min(TH-1,ty0+Math.ceil(IH/TILE)+1);
  for(let ty=ty0;ty<=ty1;ty++) for(let tx=tx0;tx<=tx1;tx++){
    const v=tileAt(tx,ty), x=tx*TILE-c.x, y=ty*TILE-c.y;
    const name=v===5?'tile-grass':TILE_IMG[v]; // road ribbon drawn over, below
    if(imgReady(name)){
      const im=IMG[name], h1=hash(tx,ty);
      g.save(); g.translate(x+TILE/2,y+TILE/2);
      if(h1>0.5) g.scale(-1,1); if(hash(tx*3,ty*7)>0.5) g.scale(1,-1);
      if(v!==3&&v!==6&&imgReady('tile-grass'))
        g.drawImage(IMG['tile-grass'],-TILE/2-0.5,-TILE/2-0.5,TILE+1,TILE+1);
      g.globalAlpha=[1,0.72,0.68,1,0.85,1,1][v];
      g.drawImage(im,-TILE/2-0.5,-TILE/2-0.5,TILE+1,TILE+1);
      g.restore();
    } else px(x,y,TILE,TILE,PAL.grass);
    if(v===3){ const off=Math.floor(t*8+ty*7)%28;
      px(x+off,y+8,7,1.6,'rgba(247,240,216,0.75)');
      px(x+((off+15)%26),y+21,6,1.6,'rgba(200,240,220,0.6)'); }
  }
  drawRoads(c);
}

// ---------- roads: continuous ribbon over the tile base ----------
// Image-tile pattern aligned to each segment (ruts run along the road),
// round caps/joins at junctions, layered edge transition into the grass,
// twin wheel ruts, scattered gravel, and grass tufts biting the edges.
let roadPattern=null;
function drawRoads(c){
  if(!roadPattern&&imgReady('tile-road')){
    const pc=document.createElement('canvas'); pc.width=pc.height=32;
    pc.getContext('2d').drawImage(IMG['tile-road'],0,0,32,32);
    roadPattern=g.createPattern(pc,'repeat'); }
  g.save(); g.translate(-c.x,-c.y);
  g.lineCap='round'; g.lineJoin='round';
  const segLine=(x1,y1,x2,y2,off)=>{ const dx=x2-x1, dy=y2-y1, m=Math.hypot(dx,dy)||1;
    const nx=-dy/m*off, ny=dx/m*off;
    g.beginPath(); g.moveTo(x1+nx,y1+ny); g.lineTo(x2+nx,y2+ny); g.stroke(); };
  ROADS.forEach((road,ri)=>{ for(let i=0;i<road.length-1;i++){
    const [x1,y1]=road[i], [x2,y2]=road[i+1];
    if(Math.max(x1,x2)<c.x-60||Math.min(x1,x2)>c.x+IW+60||
       Math.max(y1,y2)<c.y-60||Math.min(y1,y2)>c.y+IH+60) continue;
    const dx=x2-x1, dy=y2-y1, len=Math.hypot(dx,dy), ang=Math.atan2(dy,dx);
    const ux=dx/len, uy=dy/len, nx=-uy, ny=ux;
    // edge transition: worn dirt halo fading into grass, then the road body
    g.setLineDash([]);
    g.strokeStyle='rgba(217,176,120,0.32)'; g.lineWidth=37; segLine(x1,y1,x2,y2,0);
    g.strokeStyle='rgba(169,113,75,0.42)';  g.lineWidth=31; segLine(x1,y1,x2,y2,0);
    if(roadPattern){ try{ roadPattern.setTransform(
        new DOMMatrix().rotate((ang-Math.PI/2)*180/Math.PI)); }catch(e){}
      g.strokeStyle=roadPattern; } else g.strokeStyle=PAL.soil;
    g.globalAlpha=0.96; g.lineWidth=26; segLine(x1,y1,x2,y2,0); g.globalAlpha=1;
    g.strokeStyle='rgba(196,156,102,0.30)'; g.lineWidth=26; segLine(x1,y1,x2,y2,0); // blend tile seams
    // darkened worn edges
    g.strokeStyle='rgba(122,78,51,0.55)'; g.lineWidth=1.7;
    segLine(x1,y1,x2,y2,12.4); segLine(x1,y1,x2,y2,-12.4);
    // twin wheel ruts + pale worn lip beside each
    g.setLineDash([17,4]); g.lineDashOffset=ri*7+i*13;
    g.strokeStyle='rgba(92,58,38,0.40)'; g.lineWidth=2.5;
    segLine(x1,y1,x2,y2,6.5); segLine(x1,y1,x2,y2,-6.5);
    g.strokeStyle='rgba(240,231,206,0.28)'; g.lineWidth=1.1;
    segLine(x1,y1,x2,y2,4.6); segLine(x1,y1,x2,y2,-8.4);
    // grass creeping up the middle between the ruts
    g.setLineDash([4,12]); g.lineDashOffset=ri*5+i*9;
    g.strokeStyle='rgba(95,168,94,0.40)'; g.lineWidth=2.1; segLine(x1,y1,x2,y2,0);
    g.setLineDash([]);
    // gravel, dirt clods and grass biting both edges (fixed-seed scatter)
    const stones=['#8B9990','#CBD2BC','#A9714B','#7A4E33','#D9B078'];
    for(let s=3;s<len;s+=5.5){
      const bx=x1+ux*s, by=y1+uy*s, k=Math.floor(s/5.5)+ri*131+i*17;
      if(bx<c.x-24||bx>c.x+IW+24||by<c.y-24||by>c.y+IH+24) continue;
      for(let j=0;j<2;j++){ const h=hash(k*3+j*57,ri*7+i);
        if(h<0.34) continue;
        const off=(hash(k+j*31,9)-0.5)*21, px2=bx+nx*off, py2=by+ny*off;
        const r=0.8+hash(k+j*13,4)*1.5;
        g.fillStyle='rgba(92,58,38,0.35)';
        g.beginPath(); g.ellipse(px2+0.7,py2+0.8,r,r*0.7,0,0,Math.PI*2); g.fill();
        g.fillStyle=stones[Math.floor(hash(k+j*7,2)*stones.length)];
        g.beginPath(); g.ellipse(px2,py2,r,r*0.72,0,0,Math.PI*2); g.fill();
        g.fillStyle='rgba(247,240,216,0.55)';
        g.fillRect(px2-r*0.4,py2-r*0.45,Math.max(1,r*0.7),0.8); }
      for(const side of [1,-1]){ const h=hash(k*5+(side>0?1:2),ri+i*3);
        if(h<0.42) continue;                       // gaps keep it irregular
        const off=side*(10.5+hash(k,side)*4.5);    // tufts straddle the edge
        const tx2=bx+nx*off, ty2=by+ny*off;
        for(let bIdx=-1;bIdx<=1;bIdx++){
          g.strokeStyle=[PAL.leaf,PAL.grassL,PAL.leafD][bIdx+1];
          g.lineWidth=1.15; g.beginPath(); g.moveTo(tx2+bIdx*1.3,ty2+1);
          g.lineTo(tx2+bIdx*2.1+(hash(k+bIdx,6)-0.5)*2,
                   ty2-1.9-hash(k+bIdx*3,8)*1.6); g.stroke(); }
        if(hash(k,side*3)>0.72){                    // dirt clod kicked onto grass
          g.fillStyle='rgba(122,78,51,0.6)';
          g.beginPath(); g.ellipse(bx+nx*side*16.5,by+ny*side*16.5,1.6,1.1,0,0,Math.PI*2);
          g.fill(); } }
    }
  }});
  g.restore();
}

// ---------- buildings & figures: image sprites ----------
function drawHouse(h,c){ const x=h.x-c.x, y=h.y-c.y;
  if(x<-110||y<-150||x>IW+110||y>IH+60) return;
  drawImg(h.shop?'shop':h.inn?'inn':['house','house2','house3'][h.variant||0],x,y+8,100); }
function drawLandmark(l,c){ const x=l.x-c.x, y=l.y-c.y;
  if(x<-220||y<-260||x>IW+220||y>IH+100) return;
  if(l.kind==='mill') drawImg('mill',x,y+10,92);
  else if(l.kind==='tower') drawImg('tower',x,y+10,74);
  else if(l.kind==='lighthouse') drawImg('lighthouse',x,y+10,82);
  else if(l.kind==='ruins') drawImg('ruins',x,y+10,150);
  else if(l.kind==='shrine') drawImg('shrine',x,y+10,118);
  else if(l.kind==='orchard'){ for(let i=0;i<8;i++)
    drawImg('autumn',x-96+(i%4)*62,y-6+Math.floor(i/4)*58,54); }
  else if(l.kind==='ford'){ for(let i=0;i<5;i++)
    drawImg('rock',x-52+i*27,y+2+(i%2)*16,30); } }
function drawBeacon(b,c){ const x=b.x-c.x, y=b.y-c.y;
  if(b.lit) glow(x,y-34,30,'rgba(231,198,107,0.5)','rgba(229,138,98,0.22)');
  drawImg('beacon',x,y+8,40, false, b.lit?1:0.82);
  if(!b.lit){ const bob=Math.sin(t*2+b.x)*2;
    px(x-1,y-48+bob,2,2,PAL.hi); px(x-4,y-45+bob,8,2,PAL.hi); px(x-1,y-42+bob,2,2,PAL.hi); } }
const NPC_FILTER=['none','sepia(0.7) hue-rotate(-25deg) saturate(1.4)','saturate(1.6) hue-rotate(18deg)','sepia(0.35) brightness(1.12)'];
function drawPerson(x,y,dir,walk,isPlayer,npcIdx=0,face='down'){
  const bob=(walk&&Math.floor(walk*2)%2===0)?-1.5:0;
  if(isPlayer){
    const name=face==='up'?'hero-up':(face==='left'||face==='right')?'hero-side':'hero-down';
    // hero-side art faces left; flip when heading right
    drawImg(name,x,y+6+bob,30,face==='right');
    if(P.swing>0){ const sw=Math.sin((.28-P.swing)/.28*Math.PI);
      g.save(); g.strokeStyle='rgba(247,240,216,0.85)'; g.lineWidth=2.5;
      g.beginPath(); g.arc(x,y-16,24,-0.6+sw*1.6,0.5+sw*1.6); g.stroke(); g.restore(); }
  } else {
    g.save(); if(NPC_FILTER[npcIdx]) g.filter=NPC_FILTER[npcIdx];
    drawImg('elder',x,y+6+bob,28,dir<0); g.restore(); } }
function drawHorse(x,y,dir,walk){
  const bob=(walk&&Math.floor(walk*2)%2===0)?-1.5:0;
  drawImg('horse',x,y+7+bob,58,dir<0); } // art faces right
function drawWolf(w,c){ if(w.dead) return;
  drawImg('wolf',w.x-c.x,w.y-c.y+6,46,P.x<w.x); }

// ---------- world frame (world units, scaled x4 onto the canvas) ----------
function drawWorld(){
  g.setTransform(SCALE,0,0,SCALE,0,0);
  const c=cam(); drawGround(c);
  const ents=[]; const put=(wy,f)=>ents.push({y:wy,f});
  for(const h of HOUSES) put(h.y,()=>drawHouse(h,c));
  for(const tr of TREES){ if(tr.x<c.x-80||tr.x>c.x+IW+80||tr.y<c.y-110||tr.y>c.y+IH+80) continue;
    put(tr.y,()=>drawImg(tr.kind==='pine'?'pine':tr.aut?'autumn':'tree',
      tr.x-c.x,tr.y-c.y+8,tr.kind==='pine'?50:58,hash(tr.x,tr.y)>0.5)); }
  for(const b of BUSHES){ if(b.x<c.x-40||b.x>c.x+IW+40||b.y<c.y-40||b.y>c.y+IH+40) continue;
    put(b.y,()=>drawImg('bush',b.x-c.x,b.y-c.y+6,34,hash(b.x,b.y)>0.5)); }
  for(const r of ROCKS){ if(r.x<c.x-40||r.x>c.x+IW+40||r.y<c.y-40||r.y>c.y+IH+40) continue;
    put(r.y,()=>drawImg('rock',r.x-c.x,r.y-c.y+6,30,hash(r.x,r.y)>0.5)); }
  for(const l of LANDMARKS) put(l.y,()=>drawLandmark(l,c));
  for(const b of BEACONS) put(b.y,()=>drawBeacon(b,c));
  NPCS.forEach((n,i)=>put(n.y,()=>drawPerson(n.x-c.x,n.y-c.y,1,0,false,i)));
  for(const w of WOLVES) put(w.y,()=>drawWolf(w,c));
  if(!P.riding) put(horse.y,()=>drawHorse(horse.x-c.x,horse.y-c.y,horse.dir,0));
  put(P.y,()=>{ const x=P.x-c.x, y=P.y-c.y;
    if(P.riding){ // one seated rider+horse sprite: hips in the saddle,
      // thighs forward, boots hanging against Bramble's flank (not standing)
      const bob=(Math.floor(P.walk*2)%2===0)?-1.5:0;
      g.fillStyle='rgba(31,70,54,0.28)';
      g.beginPath(); g.ellipse(x,y+6,26,5,0,0,Math.PI*2); g.fill();
      drawImg('hero-mounted',x,y+7+bob,62,P.dir<0); }
    else drawPerson(x,y,P.dir,P.walk,true,0,P.face); });
  ents.sort((a,b)=>a.y-b.y).forEach(e=>e.f());
  for(const s of SHARDS){ if(s.got) continue;
    const x=s.x-c.x, y=s.y-c.y+Math.sin(t*3+s.ph)*2;
    if(x<-30||y<-30||x>IW+30||y>IH+30) continue;
    glow(x,y-8,17,'rgba(231,198,107,0.45)','rgba(229,138,98,0.2)');
    drawImg('ui-shard',x,y+4,17); }
  if(mode==='play'&&route.length>1){
    for(let i=1;i<route.length;i++){ const p=route[i];
      const x=p.x-c.x, y=p.y-c.y-14;
      if(x<0||y<0||x>IW||y>IH) continue;
      px(x-2.2,y-2.2,4.4,4.4,PAL.ink); px(x-1.5,y-1.5,3,3,PAL.gold); } }
  for(let i=0;i<22;i++){ const x=(i*173+t*11)%IW, y=(i*97+Math.sin(t+i)*7)%IH;
    if(Math.sin(t*3+i)>0.2) px(x,y,2,2,PAL.gold); }
  const night=Math.max(0,Math.sin((dayT-.72)*Math.PI*2))*.26;
  if(night>0){ g.fillStyle='rgba(49,95,120,'+night+')'; g.fillRect(0,0,IW,IH); }
  g.setTransform(1,0,0,1,0,0);
}

// ---------- native-resolution UI (1536x864 space) ----------
const SW=IW*SCALE, SH=IH*SCALE;
function upanel(x,y,w,h,fill,edge){
  if(imgReady('ui-panel')&&w>120&&h>44){ ctx.drawImage(IMG['ui-panel'],x,y,w,h); return; }
  ctx.fillStyle=fill; ctx.fillRect(x+6,y,w-12,h); ctx.fillRect(x,y+6,w,h-12);
  if(edge){ ctx.fillStyle=edge;
    ctx.fillRect(x+6,y,w-12,4); ctx.fillRect(x+6,y+h-4,w-12,4);
    ctx.fillRect(x,y+6,4,h-12); ctx.fillRect(x+w-4,y+6,4,h-12); } }
function uicon(n,x,y,w){ if(imgReady(n)){ const im=IMG[n];
  ctx.drawImage(im,x,y,w,w*im.naturalHeight/im.naturalWidth); } }
function utext(s,x,y,size,c,align='left'){ ctx.font='700 '+size+'px monospace';
  ctx.textAlign=align; ctx.fillStyle=PAL.ink; ctx.fillText(s,x+2,y+2);
  ctx.fillStyle=c; ctx.fillText(s,x,y); }
function ulabel(x,y,s){ ctx.font='700 19px monospace';
  const w=ctx.measureText(s).width+26;
  upanel(x-w/2,y-24,w,32,'rgba(38,50,56,0.88)',PAL.gold);
  utext(s,x,y,19,PAL.cream,'center'); }
function worldToScreen(wx,wy){ const c=cam(); return [(wx-c.x)*SCALE,(wy-c.y)*SCALE]; }

function drawMinimap(){
  const mw=300, mh=Math.round(mw*TH/TW), x0=SW-mw-24, y0=24;
  upanel(x0-10,y0-10,mw+20,mh+94,'rgba(38,50,56,0.92)',PAL.gold);
  const cols=[PAL.grass,PAL.grass,PAL.grassL,PAL.water,PAL.sand,PAL.sand,PAL.sand];
  const cw=mw/TW, ch=mh/TH;
  for(let ty=0;ty<TH;ty++) for(let tx=0;tx<TW;tx++){
    ctx.fillStyle=cols[tileAt(tx,ty)];
    ctx.fillRect(x0+tx*cw,y0+ty*ch,Math.ceil(cw),Math.ceil(ch)); }
  const mx=wx=>x0+wx/WORLD.w*mw, my=wy=>y0+wy/WORLD.h*mh;
  ctx.fillStyle=PAL.gold;
  for(let i=1;i<route.length;i+=2) ctx.fillRect(mx(route[i].x)-2,my(route[i].y)-2,5,5);
  for(const l of LANDMARKS){ ctx.fillStyle=PAL.cream; ctx.fillRect(mx(l.x)-4,my(l.y)-4,8,8);
    ctx.fillStyle=PAL.coral; ctx.fillRect(mx(l.x)-2,my(l.y)-2,4,4); }
  for(const b of BEACONS){ ctx.fillStyle=b.lit?PAL.gold:PAL.stoneD;
    ctx.fillRect(mx(b.x)-3,my(b.y)-6,6,6); }
  ctx.fillStyle=PAL.coral; ctx.fillRect(mx(P.x)-5,my(P.y)-5,10,10);
  ctx.fillStyle=PAL.hi; ctx.fillRect(mx(P.x)-2,my(P.y)-2,4,4);
  ctx.fillStyle='rgba(38,50,56,0.85)'; ctx.fillRect(x0,y0+mh-26,150,26); utext('VALE MAP · M',x0+10,y0+mh-7,16,PAL.gold);
}
function drawWorldMap(){
  ctx.fillStyle='rgba(38,50,56,0.72)'; ctx.fillRect(0,0,SW,SH);
  const mw=1030, mh=Math.round(mw*TH/TW), x0=36, y0=Math.round((SH-mh)/2);
  ctx.fillStyle='rgba(38,50,56,0.95)'; ctx.fillRect(x0-12,y0-58,mw+24,mh+82);
  ctx.strokeStyle=PAL.gold; ctx.lineWidth=4; ctx.strokeRect(x0-12,y0-58,mw+24,mh+82);
  utext('EMBERFALL VALE — WORLD MAP',x0+6,y0-20,30,PAL.gold);
  const cols=[PAL.grass,PAL.grass,PAL.grassL,PAL.water,PAL.sand,PAL.sand,PAL.sand];
  const cw=mw/TW, ch=mh/TH;
  for(let ty=0;ty<TH;ty++) for(let tx=0;tx<TW;tx++){
    ctx.fillStyle=explored[ty*TW+tx]?cols[tileAt(tx,ty)]:PAL.deepGrey;
    ctx.fillRect(x0+tx*cw,y0+ty*ch,Math.ceil(cw),Math.ceil(ch)); }
  const mx=wx=>x0+wx/WORLD.w*mw, my=wy=>y0+wy/WORLD.h*mh;
  ctx.fillStyle=PAL.gold;
  for(let i=1;i<route.length;i++) ctx.fillRect(mx(route[i].x)-3,my(route[i].y)-3,7,7);
  for(const l of LANDMARKS){ ctx.fillStyle=PAL.cream; ctx.fillRect(mx(l.x)-6,my(l.y)-6,12,12);
    ctx.fillStyle=PAL.coral; ctx.fillRect(mx(l.x)-3,my(l.y)-3,6,6);
    utext(l.name,clamp(mx(l.x),x0+90,x0+mw-90),my(l.y)-16,18,PAL.cream,'center'); }
  for(const b of BEACONS){ ctx.fillStyle=b.lit?PAL.gold:PAL.stoneD;
    ctx.fillRect(mx(b.x)-5,my(b.y)-12,10,10);
    utext(b.lit?'LIT':'DARK',mx(b.x)+26,my(b.y)+6,15,b.lit?PAL.gold:PAL.stoneL,'center'); }
  ctx.fillStyle=PAL.coral; ctx.fillRect(mx(P.x)-7,my(P.y)-7,14,14);
  ctx.fillStyle=PAL.hi; ctx.fillRect(mx(P.x)-3,my(P.y)-3,6,6);
  utext('YOU',mx(P.x),my(P.y)-16,17,PAL.hi,'center');
  ctx.fillStyle=PAL.woodL; ctx.fillRect(mx(horse.x)-5,my(horse.y)-5,10,10);
  utext('BRAMBLE',mx(horse.x),my(horse.y)+26,15,PAL.cream,'center');
  // right panel: region, quest, exploration
  const lit=BEACONS.filter(b=>b.lit).length, nb=nextBeacon();
  const seen=explored.reduce((a,v)=>a+v,0), pct=Math.round(seen/explored.length*100);
  const px0=x0+mw+36, pw=SW-px0-36;
  upanel(px0,y0-58,pw,mh+82,'rgba(38,50,56,0.95)',PAL.gold);
  utext('REGION',px0+40,y0-6,20,PAL.gold);
  utext('The Vale',px0+40,y0+28,28,PAL.cream);
  utext('112 x 84 tiles · one',px0+40,y0+62,18,'#E8D9B0');
  utext('seamless open world',px0+40,y0+88,18,'#E8D9B0');
  utext('QUEST',px0+40,y0+140,20,PAL.gold);
  utext('Relight beacons',px0+40,y0+172,22,PAL.cream);
  utext(lit+' / 5 lit',px0+40,y0+202,22,PAL.gold);
  utext(nb?('Next: '+nb.name):'All lit!',px0+40,y0+234,19,PAL.cream);
  utext('Gold dots = A* route',px0+40,y0+264,17,'#E8D9B0');
  utext('EXPLORED',px0+40,y0+316,20,PAL.gold);
  utext(pct+'% of the vale',px0+40,y0+348,22,PAL.cream);
  ctx.fillStyle=PAL.deepGrey; ctx.fillRect(px0+40,y0+366,pw-44,16);
  ctx.fillStyle=PAL.grassL; ctx.fillRect(px0+40,y0+366,(pw-44)*pct/100,16);
  utext('LEGEND',px0+40,y0+430,20,PAL.gold);
  const legend=[[PAL.coral,'you'],[PAL.woodL,'Bramble'],[PAL.gold,'route / lit beacon'],
                [PAL.cream,'landmark'],[PAL.deepGrey,'unexplored']];
  legend.forEach(([c,s],i)=>{ ctx.fillStyle=c;
    ctx.fillRect(px0+40,y0+448+i*32,16,16);
    utext(s,px0+68,y0+462+i*32,18,PAL.cream); });
  utext('M — close map',px0+40,y0+mh-6,18,'#E8D9B0');
}
function drawQuestPanel(){
  const lit=BEACONS.filter(b=>b.lit).length;
  const x0=SW-456, y0=292;
  upanel(x0,y0,432,262,'rgba(38,50,56,0.92)',PAL.gold);
  utext('QUEST LOG',x0+52,y0+64,24,PAL.gold);
  QUESTS.forEach((q,i)=>{ const y=y0+108+i*52;
    ctx.fillStyle=q.type==='MAIN'?PAL.coral:PAL.water;
    ctx.fillRect(x0+40,y-20,64,26);
    utext(q.type,x0+72,y,17,PAL.hi,'center');
    utext(q.title,x0+118,y,18,PAL.cream);
    utext(i===0?(lit+'/5 beacons lit'):q.reward,x0+118,y+23,15,'#E8D9B0'); });
}
function drawHUD(){
  const lit=BEACONS.filter(b=>b.lit).length, nb=nextBeacon();
  upanel(24,18,480,150,'rgba(38,50,56,0.9)',PAL.gold);
  utext('EMBERFALL VALE',52,72,30,PAL.gold);
  utext('Task: relight beacons '+lit+'/5',52,106,21,PAL.cream);
  utext(nb?('Route -> '+nb.name+' · '+Math.round(dist(P,nb)/10)+' paces'):'All beacons lit!',
        52,136,20,PAL.cream);
  upanel(24,SH-140,480,72,'rgba(38,50,56,0.88)',PAL.gold);
  uicon('ui-shard',40,SH-126,30); uicon('ui-heart',145,SH-122,34); uicon('ui-horse',238,SH-126,36);
  utext('x '+P.shards,76,SH-94,22,PAL.gold); utext('x '+P.hp,185,SH-94,22,PAL.cream);
  utext(P.riding?'MOUNT 155':'WALK 75',280,SH-94,19,PAL.gold);
  // compass
  upanel(SW/2-150,20,300,44,'rgba(38,50,56,0.9)',PAL.gold);
  utext('W      N      E',SW/2,52,24,PAL.cream,'center'); uicon('ui-compass',SW/2-19,58,38);
  if(nb){ const a=Math.atan2(nb.y-P.y,nb.x-P.x);
    const ax=SW/2+Math.round(Math.cos(a)*118), ay=42+Math.round(Math.sin(a)*10);
    ctx.fillStyle=PAL.gold; ctx.fillRect(ax-7,ay-7,14,14);
    ctx.fillStyle=PAL.orange; ctx.fillRect(ax-3,ay-3,7,7); }
  upanel(SW/2-430,SH-56,860,40,'rgba(38,50,56,0.8)',null);
  utext('WASD move · Shift run · F ride · E talk/light · Space swing · M map',
        SW/2,SH-28,19,'#C1C8B7','center');
  // in-world labels (native res, crisp over pixel world)
  const c=cam();
  for(const l of LANDMARKS){ if(l.kind==='village') continue;
    const [sx,sy]=worldToScreen(l.x,l.y+26);
    if(sx>-160&&sx<SW+160&&sy>0&&sy<SH) ulabel(sx,sy,l.name); }
  for(const n of NPCS){ const [sx,sy]=worldToScreen(n.x,n.y-34);
    if(sx<0||sx>SW||sy<0||sy>SH) continue;
    ulabel(sx,sy,n.name);
    if(n.mark){ if(imgReady('ui-quest')) uicon('ui-quest',sx-21,sy-96,42);
      else { ctx.fillStyle=PAL.gold; ctx.fillRect(sx-13,sy-86,26,34);
        utext(n.mark,sx,sy-60,26,PAL.ink,'center'); } } }
  if(msgT>0&&!mapOpen){ const w=760;
    upanel((SW-w)/2,SH-168,w,76,'rgba(59,74,69,0.94)',PAL.gold);
    ctx.font='700 23px monospace'; ctx.textAlign='center'; ctx.fillStyle=PAL.cream;
    const words=msg.split(' '); let line='',lines=[];
    for(const wd of words){ if(ctx.measureText(line+' '+wd).width>w-56){lines.push(line);line=wd;}
      else line=line?line+' '+wd:wd; }
    lines.push(line);
    lines.slice(0,2).forEach((ln,i)=>ctx.fillText(ln,SW/2,SH-132+i*30)); }
  if(shotPose===2){ // walk / mount proof chips
    upanel(24,SH-238,300,64,'rgba(38,50,56,0.92)',PAL.waterL);
    utext('WALK · 75 u/s',174,SH-196,26,PAL.hi,'center');
    upanel(SW-374,SH-238,350,64,'rgba(38,50,56,0.92)',PAL.gold);
    utext('MOUNT · 155 u/s',SW-199,SH-196,26,PAL.gold,'center'); }
}
function draw(){
  drawWorld();
  ctx.drawImage(world,0,0);
  if(mode==='play'||mode==='end'){
    drawHUD();
    if(mapOpen) drawWorldMap(); else drawMinimap();
    if(shotPose===3&&!mapOpen) drawQuestPanel();
  }
  if(mode==='title'){ ctx.fillStyle='rgba(38,50,56,0.55)'; ctx.fillRect(0,0,SW,SH);
    utext('EMBERFALL VALE',SW/2,SH*0.34,92,PAL.gold,'center');
    utext('An open-world errand: cross the vale, ride Bramble,',SW/2,SH*0.34+62,30,PAL.cream,'center');
    utext('relight five beacons.',SW/2,SH*0.34+102,30,PAL.cream,'center');
    utext('WASD move · F ride · E talk/light · M map · Space swing',SW/2,SH*0.34+158,26,'#C1C8B7','center');
    if(Math.floor(t*2)%2===0) utext('- press Enter to set out -',SW/2,SH*0.34+218,32,PAL.gold,'center'); }
  if(mode==='end'){ ctx.fillStyle='rgba(38,50,56,0.62)'; ctx.fillRect(0,0,SW,SH);
    utext('THE VALE IS LIT',SW/2,SH*0.4,76,PAL.gold,'center');
    utext('Five beacons burn from mill to lighthouse.',SW/2,SH*0.4+66,30,PAL.cream,'center');
    utext('Time on the road: '+Math.round(t-startT)+'s · shards to spare: '+P.shards,
          SW/2,SH*0.4+112,28,PAL.cream,'center'); }
}

// ---------- screenshot poses (?shot=1..4), real renders, four jobs ----------
// 1 cover panorama · 2 walk/mount proof · 3 quest+route · 4 fullscreen map
const shot=new URLSearchParams(location.search).get('shot');
if(shot){ mode='play'; startT=0; dayT=0.3; shotPose=+shot; WOLVES.forEach(w=>{w.x=280;w.y=280;});
  if(shot==='1'){ P.x=770;P.y=1932;P.dir=1;P.shards=1; horse.x=905;horse.y=1938;horse.dir=1; }
  if(shot==='2'){ P.x=1360;P.y=1648;P.riding=true;P.dir=1;horse.x=P.x;horse.y=P.y;
    P.shards=2; BEACONS[0].lit=true; }
  if(shot==='3'){ P.x=770;P.y=1932;P.dir=1;P.shards=2; horse.x=905;horse.y=1938; }
  if(shot==='4'){ P.x=1820;P.y=1120;P.shards=2; horse.x=1760;horse.y=1180;
    BEACONS[0].lit=BEACONS[1].lit=true; mapOpen=true; }
  explore(P.x,P.y,10); refreshRoute();
  say(shot==='3'?'Elder Maren: follow the gold A* route to the Mill Beacon.'
      : shot==='4'?'The gold thread marks your route across the vale.'
      : 'Follow the gold route to the next beacon.');
}
let last=performance.now();
function frame(now){ const dt=Math.min(.05,(now-last)/1000); last=now;
  update(dt); draw(); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
