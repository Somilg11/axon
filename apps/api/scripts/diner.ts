import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { v1 } from '@axon/contracts'
import { z } from 'zod'

// Single signed-in demo diner. A real backend resolves both fields from its authenticated session.
const key = process.env.AXON_INTEGRATION_KEY
if (!key || !/^axb_[A-Za-z0-9_-]{43}$/.test(key))
  throw new Error('Supply a server integration key.')
const session = randomUUID()
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Basil · Delivery help</title>
<style>body{background:#f6f5ec;color:#173e31;font:16px/1.5 system-ui;margin:8vh auto;padding:18px;max-width:540px}main{background:white;padding:6%;border-radius:24px}h1{letter-spacing:-1px;line-height:1.15}button,input{font:inherit;padding:12px;border-radius:12px;border:1px solid #bdcdbf;background:white;color:inherit}input{width:100%;box-sizing:border-box;margin:12px 0}button{cursor:pointer;margin:4px 0;font-size:14px}form button{background:#19593f;color:white;width:100%}article{border-radius:12px;background:#edf5ea;margin-top:20px;padding:18px}small{overflow-wrap:anywhere}</style>
<strong>BASIL / DELIVERY HELP</strong><p>Signed in as Demo diner · Synthetic orders</p>
<main><h1>How can we help?</h1><button>Where is my order ORD-2005?</button> <button>How long does delivery take?</button>
<form><input aria-label="Message" required maxlength="500" placeholder="Ask about your delivery"><button>Send question</button></form><article role="status" hidden><strong></strong><p></p><small></small></article></main>
<script>const box=document.querySelector('article'),input=document.querySelector('input'),form=document.querySelector('form')
document.querySelectorAll('main>button').forEach(b=>b.onclick=()=>{input.value=b.textContent;input.focus()})
form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('button');btn.disabled=true;box.hidden=false;box.children[0].textContent=input.value;box.children[1].textContent='Checking…';box.children[2].textContent=''
try{const r=await fetch('/ask',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:input.value,requestId:crypto.randomUUID()})});if(!r.ok)throw Error();const data=await r.json();box.children[1].textContent=data.answer;box.children[2].textContent=data.citations.map(c=>c.title+' · '+c.chunk).join(' ')||data.reason}catch{box.children[1].textContent='Support is temporarily unavailable. Please try again.'}finally{btn.disabled=false}}
</script></html>`
createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  if (req.headers.host !== '127.0.0.1:3100') return res.writeHead(403).end()
  if (req.url === '/' && req.method === 'GET')
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page)
  if (req.url !== '/ask' || req.method !== 'POST' || req.headers.origin !== 'http://127.0.0.1:3100')
    return res.writeHead(403).end()
  try {
    let raw = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 2500) return res.writeHead(413).end()
    }
    const body = z
      .object({ question: z.string().trim().min(1).max(500), requestId: z.string().uuid() })
      .strict()
      .parse(JSON.parse(raw))
    const reply = await fetch('http://127.0.0.1:4000/v1/chat', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, session, customer: 'demo-diner' }),
    })
    if (!reply.ok) return res.writeHead(reply.status).end()
    const { answer, reason, citations } = v1.bots.result.parse(await reply.json())
    res
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ answer, reason, citations }))
  } catch {
    res.writeHead(400).end()
  }
}).listen(3100, '127.0.0.1', () => console.log('Diner ready on loopback port 3100'))
