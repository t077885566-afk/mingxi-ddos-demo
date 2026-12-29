const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const nodes=new Map(), listeners={};
const dummy=new Proxy({}, {get:()=>()=>{}});
const get=id=>{if(!nodes.has(id))nodes.set(id,{style:{},classList:dummy,getContext:()=>dummy,focus(){},addEventListener(){}});return nodes.get(id)};
const ctx={document:{getElementById:get,querySelectorAll:()=>[]},window:{addEventListener(k,v){listeners[k]=v}},performance:{now:()=>0},requestAnimationFrame(){},console};
let js=fs.readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0];const at=js.lastIndexOf('})();');js=js.slice(0,at)+'globalThis.expose={start,guard,push,step,draw,keys,P,crowd,guardPosition,shelves,getMode:()=>mode,getRemaining:()=>remaining,getClock:()=>clock};'+js.slice(at);vm.createContext(ctx);vm.runInContext(js,ctx);const g=ctx.expose;
const run=(defend,skill)=>{g.start();if(defend)g.guard();g.keys.add('up');let uses=0;for(let t=16.67;t<15100&&g.getMode()==='playing';t+=16.67){g.step(1/60,t);if(skill&&g.getClock()>.42&&g.getMode()==='playing'&&g.push())uses++}console.log(JSON.stringify({defend,skill,uses,mode:g.getMode(),remaining:g.getRemaining(),crowd:g.crowd.length,y:g.P.y}));return {mode:g.getMode(),remaining:g.getRemaining()}};
g.start();g.draw();const origin=g.crowd.map(o=>[o.x,o.y]);for(let t=16.67;t<1000;t+=16.67)g.step(1/60,t);let moved=g.crowd.filter((o,i)=>Math.hypot(o.x-origin[i][0],o.y-origin[i][1])>3).length;assert(moved>40);console.log('wandering NPCs:',moved);
g.start();let prevented=false;listeners.keydown({code:'Space',key:' ',repeat:false,preventDefault(){prevented=true}});assert(prevented);assert.equal(g.push(),false);for(let t=16.67;t<3000;t+=16.67)g.step(1/60,t);assert.equal(g.push(),false);g.step(1/60,3010);assert.equal(g.push(),true);console.log('3s push cooldown OK');
const a=run(false,false),b=run(false,true),c=run(true,false);assert.equal(c.mode,'win');assert.equal(a.mode,'lose');assert.equal(b.mode,'win');assert(b.remaining>0&&b.remaining<=1.5,'Unassisted push route should finish near the 1-second target');assert(c.remaining>10,'Guard route stays significantly easier');

// 3D security guards enter along the lower corridor, then walk up the aisle.
g.start();g.guard();for(let i=1;i<=100;i++){g.step(1/60,i*16.6667);for(const side of [-1,1]){const o=g.guardPosition(side);for(const a of g.shelves){const x=Math.max(a.x,Math.min(o.x,a.x+a.w)),y=Math.max(a.y,Math.min(o.y,a.y+a.h));assert(Math.hypot(o.x-x,o.y-y)>=16,'Guard must stay clear of shelves')}}}console.log('Guard walkway OK');
