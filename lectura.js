const byId=id=>document.getElementById(id)
const english=()=>document.documentElement.lang==='en'
const pick=(es,en)=>english()?en:es
function reveal(hash){
  const project=document.getElementById(hash.slice(1))
  if(!project?.matches('details.project'))return
  project.open=true
  project.scrollIntoView({behavior:'instant'})
}
document.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener('click',()=>reveal(a.hash)))
window.addEventListener('hashchange',()=>reveal(location.hash))
reveal(location.hash)

const fileInput=byId('documentFile'),status=byId('ocrStatus'),source=byId('source')
function announce(es,en,warning=false){
  status.textContent=pick(es,en)
  status.classList.toggle('warn',warning)
}
function clearSource(){
  source.hidden=true
  source.open=false
  byId('recognized').textContent=''
  status.textContent=''
}
document.querySelectorAll('[data-sample]').forEach(button=>button.addEventListener('click',clearSource))
const labels=[
  /^(?:proveedor|emisor|supplier|vendor|raz[oó]n social)\b/i,
  /^(?:(?:n[º°o.]|n[uú]mero)\s*(?:de )?)?(?:factura|invoice)\b(?:\s*(?:number|no\.?|n[º°.]|n[uú]mero)\s*)?/i,
  /^(?:fecha(?: de (?:emisi[oó]n|factura))?|invoice date|date)\b/i,
  /^(?:concepto|descripci[oó]n|description|detalle|service)\b/i,
  /^(?:base(?: imponible)?|subtotal|net(?: amount)?|importe neto)\b/i,
  /^(?:cuota\s+)?(?:iva|vat|i\.v\.a\.)\s*(?:\(?\d+(?:[.,]\d+)?\s*%\)?)?/i,
  /^(?:(?:importe|grand)\s+)?total\b(?:\s+(?:factura|a pagar|due|invoice|incluido))?/i
]
function extract(raw){
  const rows=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
  const data=labels.map((pattern,i)=>{
    const candidates=new Set()
    for(const line of rows){
      if(!pattern.test(line))continue
      let value=line.replace(pattern,'').replace(/^[\s:#|·]+/,'').trim()
      if(i===1&&!/\d/.test(value))continue
      if(i===2)value=value.match(/\b(?:\d{4}-\d\d-\d\d|\d\d[/-]\d\d[/-]\d{4})\b/)?.[0]||''
      if(i>=4){
        if(/[$£]|USD|GBP/i.test(value))continue
        value=value.replace(/EUR|€/gi,'').trim()
        if(!/^\d[\d., ]*$/.test(value))continue
      }
      if(value)candidates.add(value)
    }
    return candidates.size===1?[...candidates][0]:''
  })
  return fields.map((f,i)=>f[english()?1:0]+': '+data[i]).join('\n')
}
const url=name=>new URL('lector/'+name,import.meta.url).href
function surface(w,h){
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(w)
  canvas.height=Math.ceil(h)
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,w,h)
  return ctx
}
async function processFile(file){
  let worker,task
  async function recognize(canvas){
    announce('Preparando OCR local…','Preparing local OCR…')
    if(!worker){
      const {default:T}=await import('./lector/tesseract.esm.min.js')
      worker=await T.createWorker(['spa','eng'],1,{
        workerPath:url('worker.min.js'),corePath:url('tesseract-core-lstm.wasm.js'),
        langPath:url(''),workerBlobURL:false,
        logger:m=>{
          if(m.status==='recognizing text'){
            announce('Leyendo imagen ','Reading image ')
            status.textContent+=Math.round(m.progress*100)+'%'
          }
        }
      })
      await worker.setParameters({tessedit_pageseg_mode:'6'})
    }
    return (await worker.recognize(canvas)).data.text
  }
  try{
    if(file.type==='application/pdf'){
      const pdf=await import('./lector/pdf.min.mjs')
      pdf.GlobalWorkerOptions.workerSrc=url('pdf.worker.min.mjs')
      task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,useSystemFonts:true,stopAtErrors:true})
      const doc=await task.promise
      if(doc.numPages>4)throw Error('pages')
      const pages=[]
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i)
        const {items}=await page.getTextContent()
        const lines=[]
        for(const t of items){
          if(!t.str?.trim())continue
          const [x,y]=t.transform.slice(4)
          let line=lines.find(l=>Math.abs(l.y-y)<3)
          if(!line){line={y,parts:[]};lines.push(line)}
          line.parts.push({x,value:t.str.trim()})
        }
        const text=lines.sort((a,b)=>b.y-a.y).map(l=>l.parts.sort((a,b)=>a.x-b.x).map(p=>p.value).join(' ')).join('\n')
        if(text.length>35&&text.split(/\n/).filter(l=>labels.some(r=>r.test(l.trim()))).length>=2)pages.push(text)
        else{
          const base=page.getViewport({scale:1})
          const viewport=page.getViewport({scale:2300/Math.max(base.width,base.height)})
          const ctx=surface(viewport.width,viewport.height)
          await page.render({canvasContext:ctx,viewport}).promise
          pages.push(await recognize(ctx.canvas))
        }
        page.cleanup()
      }
      return pages.join('\n')
    }
    if(!['image/jpeg','image/png'].includes(file.type))throw Error('type')
    const image=await createImageBitmap(file)
    const scale=Math.min(2,2400/Math.max(image.width,image.height))
    const ctx=surface(image.width*scale,image.height*scale)
    ctx.drawImage(image,0,0,ctx.canvas.width,ctx.canvas.height)
    image.close()
    return await recognize(ctx.canvas)
  }finally{
    await worker?.terminate()
    await task?.destroy()
  }
}
async function readFile(file){
  if(!file)return
  clearSource()
  if(file.size>10*1024*1024)return announce('El archivo supera los 10 MB.','File exceeds 10 MB.',true)
  const controls=document.querySelectorAll('#facturas button,#documentFile,#invoiceText,#lang')
  controls.forEach(c=>c.disabled=true)
  announce('Leyendo factura…','Reading invoice…')
  try{
    const raw=await processFile(file)
    if(!raw.trim())throw Error('empty')
    byId('recognized').textContent=raw
    source.hidden=false
    const text=extract(raw)
    if(text.length>1600)throw Error('length')
    input.value=text
    edited=true
    document.querySelectorAll('[data-sample]').forEach(b=>b.setAttribute('aria-pressed','false'))
    const count=parseInvoice(text).values.filter(v=>v!==null).length
    announce(count+'/7 campos leídos. Comprueba el resultado con el original.',count+'/7 fields read. Check the results against the original.',count<7)
  }catch(e){
    input.value=extract('')
    edited=true
    document.querySelectorAll('[data-sample]').forEach(b=>b.setAttribute('aria-pressed','false'))
    if(e.message==='pages')announce('Máximo de cuatro páginas.','Four pages maximum.',true)
    else announce('No se pudo leer. Prueba un PDF sin contraseña o una imagen nítida.','Reading failed. Try an unlocked PDF or a clear image.',true)
  }finally{
    controls.forEach(c=>c.disabled=false)
    renderInvoice()
  }
}
fileInput.onchange=()=>{const file=fileInput.files[0];fileInput.value='';readFile(file)}
for(const [id,ext] of [['samplePDF','pdf'],['sampleImage','png']]){
  byId(id).onclick=async()=>{
    clearSource()
    announce('Cargando ejemplo…','Loading example…')
    const buttons=[byId('samplePDF'),byId('sampleImage'),fileInput]
    buttons.forEach(b=>b.disabled=true)
    try{
      const response=await fetch(url('ejemplo.'+ext))
      if(!response.ok)throw Error()
      await readFile(await response.blob())
    }catch{announce('Ejemplo no disponible.','Sample unavailable.',true)}
    finally{buttons.forEach(b=>b.disabled=false)}
  }
}
