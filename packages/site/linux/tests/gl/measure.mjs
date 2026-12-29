import { createServer } from 'node:http'
import { chromium } from 'playwright'
const common = `
function prog(gl){const s=(t,src)=>{const h=gl.createShader(t);gl.shaderSource(h,src);gl.compileShader(h);return h}
const p=gl.createProgram();gl.attachShader(p,s(35633,'#version 300 es\\nuniform vec4 o;void main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.0-1.0+o.xy*0.001,0,1);}'))
gl.attachShader(p,s(35632,'#version 300 es\\nprecision mediump float;uniform vec4 o;out vec4 c;void main(){c=vec4(o.z,.5,.5,1);}'));gl.linkProgram(p);gl.useProgram(p);return gl.getUniformLocation(p,'o')}
const median=a=>{a.sort((x,y)=>x-y);return +a[a.length>>1].toFixed(3)}
`
const bitmapWorker = common + `
const c=new OffscreenCanvas(1920,1080),gl=c.getContext('webgl2',{antialias:false,alpha:true,depth:false});const u=prog(gl),px=new Uint8Array(4)
const d=new OffscreenCanvas(1920,1080).getContext('webgl2');const t=d.createTexture();d.bindTexture(d.TEXTURE_2D,t)
const out={}
for (const touch of [false,true]) { const draw=[],take=[],use=[]
for(let i=0;i<60;i++){let a=performance.now();gl.clearColor(i%2,.2,.3,1);gl.clear(16384);gl.uniform4f(u,0,0,.5,0);gl.drawArrays(4,0,3);if(touch)gl.readPixels(0,0,1,1,6408,5121,px)
let b=performance.now();const bm=c.transferToImageBitmap();let e=performance.now();d.texImage2D(d.TEXTURE_2D,0,d.RGBA,d.RGBA,d.UNSIGNED_BYTE,bm);d.readPixels(0,0,1,1,6408,5121,px);let f=performance.now();bm.close();if(i>10){draw.push(b-a);take.push(e-b);use.push(f-e)}}
out[touch?'after_finish':'no_finish']={draw_ms:median(draw),transfer_ms:median(take),texImage2D_of_bitmap_ms:median(use)}}
postMessage(out)
`
const consumer = common + `
onmessage=e=>{const sab=e.data.sab,h=new Int32Array(sab,0,64),w=new Uint32Array(sab,256),f=new Float32Array(sab,256),mask=w.length-1
const c=new OffscreenCanvas(64,64),gl=c.getContext('webgl2',{antialias:false});const u=prog(gl),px=new Uint8Array(4)
postMessage('ready');let tail=0,busy=0
const step=()=>{for(;;){let head=Atomics.load(h,16)>>>0;if(head===tail){Atomics.store(h,17,1);const r=Atomics.waitAsync(h,16,tail|0);if((Atomics.load(h,16)>>>0)!==tail){Atomics.store(h,17,0);continue}if(r.async){r.value.then(step);return}continue}
const a=performance.now();while(tail!==head){const i=tail&mask,op=w[i],n=w[i+1];if(op===1)gl.uniform4f(u,f[i+2],f[i+3],f[i+4],f[i+5]);else if(op===2)gl.drawArrays(w[i+2],w[i+3],w[i+4]);else if(op===3){gl.readPixels(0,0,1,1,6408,5121,px);Atomics.add(h,48,1);Atomics.notify(h,48)}tail=(tail+n)>>>0}
busy+=performance.now()-a;Atomics.store(h,32,tail|0);Atomics.notify(h,32);if(w.length&&0)break}}
step();self.busy=()=>busy}
`
const producer = common + `
onmessage=e=>{const sab=e.data.sab,h=new Int32Array(sab,0,64),w=new Uint32Array(sab,256),f=new Float32Array(sab,256),mask=w.length-1
let head=0,done=0
const rec=(op,n)=>{const i=head&mask;if(i+n>w.length){w[i]=0;w[i+1]=w.length-i;head=(head+w.length-i)>>>0;return rec(op,n)}
while(((head+n-Atomics.load(h,32))>>>0)>w.length){const t=Atomics.load(h,32);Atomics.wait(h,32,t,100)}w[i]=op;w[i+1]=n;return i}
const pub=n=>{head=(head+n)>>>0;Atomics.store(h,16,head|0);if(Atomics.load(h,17)){Atomics.store(h,17,0);Atomics.notify(h,16)}}
const sync=()=>{rec(3,2);pub(2);done++;let v;while((v=Atomics.load(h,48))<done)Atomics.wait(h,48,v,100)}
const enc=[],all=[],rt=[]
for(let k=0;k<20;k++){const a=performance.now();for(let j=0;j<10000;j++){let i=rec(1,6);f[i+2]=j&7;f[i+3]=j&3;f[i+4]=.5;f[i+5]=0;pub(6);i=rec(2,6);w[i+2]=4;w[i+3]=0;w[i+4]=3;pub(6)}
const b=performance.now();sync();const c=performance.now();if(k>4){enc.push(b-a);all.push(c-a)}}
for(let k=0;k<200;k++){const a=performance.now();sync();rt.push(performance.now()-a)}
postMessage({encode_ms:median(enc),total_ms:median(all),sync_roundtrip_ms:median(rt)})}
`
const direct = common + `
const c=new OffscreenCanvas(64,64),gl=c.getContext('webgl2',{antialias:false});const u=prog(gl),px=new Uint8Array(4);const call=[],all=[]
for(let k=0;k<20;k++){const a=performance.now();for(let j=0;j<10000;j++){gl.uniform4f(u,j&7,j&3,.5,0);gl.drawArrays(4,0,3)}const b=performance.now();gl.readPixels(0,0,1,1,6408,5121,px);const d=performance.now();if(k>4){call.push(b-a);all.push(d-a)}}
postMessage({calls_ms:median(call),total_ms:median(all),renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL??7937)})
`
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' }); r.end('<p>') }).listen(0)
const b = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
const p = await b.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/`)
const run = src => p.evaluate(src => new Promise((ok, no) => { const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); w.onmessage = e => { ok(e.data); w.terminate() }; w.onerror = e => no(e.message) }), src)
console.log('bitmap 1920x1080', await run(bitmapWorker))
console.log('direct 10000 draws', await run(direct))
console.log('ring 10000 draws', await p.evaluate(([c, q]) => new Promise(ok => { const mk = s => new Worker(URL.createObjectURL(new Blob([s], { type: 'text/javascript' }))); const sab = new SharedArrayBuffer(256 + (1 << 20)); const C = mk(c), Q = mk(q); C.onmessage = () => Q.postMessage({ sab }); Q.onmessage = e => ok(e.data); C.postMessage({ sab }) }), [consumer, producer]))
await b.close(); srv.close()
