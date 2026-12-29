const fs = require('fs'), vm = require('vm');
const nodes = new Map();
const dummy = new Proxy({}, {get:()=>()=>{}});
const get = id => { if(!nodes.has(id)) nodes.set(id,{style:{},classList:dummy,getContext:()=>dummy,focus(){},addEventListener(){}}); return nodes.get(id) };
const ctx={document:{getElementById:get,querySelectorAll:()=>[]},window:{addEventListener(){}},performance:{now:()=>0},requestAnimationFrame(){},console};
let js=fs.readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0];
const at=js.lastIndexOf('})();'); js=js.slice(0,at)+'globalThis.expose={start,guard,step,draw,keys,P,crowd,getMode:()=>mode,getRemaining:()=>remaining};'+js.slice(at);
vm.createContext(ctx);vm.runInContext(js,ctx);
const x=ctx.expose; x.draw();
for(const defend of [false,true]){x.start(); if(defend)x.guard(); x.keys.add('up'); for(let t=16.67;t<15050&&x.getMode()==='playing';t+=16.67){x.step(1/60,t);} console.log(JSON.stringify({defend,mode:x.getMode(),remaining:x.getRemaining(),crowd:x.crowd.length,playerY:x.P.y})); if(x.getMode()!==(defend?'win':'lose'))process.exitCode=1}
