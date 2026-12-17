// Clasificador multinomial de Naive Bayes con suavizado de Laplace.
const classes = [
  ['Transporte','Transport','transporte envío envíos reparto entrega entrega mensajería urgente portes ruta camión carga palés expedición transporte nacional logística mercancía transporte internacional shipping delivery freight courier express shipment trucking transport haulage'],
  ['Embalaje','Packaging','embalaje cajas caja cartón cartón ondulado cinta adhesiva bobina film plástico envases relleno burbujas precinto etiquetas papel sobres packaging boxes cardboard box tape wrapping wrap labels bubble mailers packing'],
  ['Tecnología','Technology','software licencia licencias suscripción mensual nube alojamiento web servidor soporte informático mantenimiento dominio aplicación correo digital software subscription hosting server cloud license technical support email monthly storage']
]
function words(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').match(/[a-z]+/g)||[]
}
const vocab = new Set()
const models = classes.map(([es,en,examples])=>{
  const tokens=words(examples), counts=new Map()
  for(const token of tokens){
    vocab.add(token)
    counts.set(token,(counts.get(token)||0)+1)
  }
  return {es,en,counts,size:tokens.length}
})
function classify(description){
  const tokens=words(description).filter(t=>vocab.has(t))
  const scores=models.map(model=>({
    model, score:tokens.reduce((sum,t)=>sum+Math.log(((model.counts.get(t)||0)+1)/(model.size+vocab.size)),0)
  })).sort((a,b)=>b.score-a.score)
  return scores[0].score-scores[1].score>0.45 ? scores[0].model : null
}
function cents(value){
  const v=value.replace(/\s/g,'').replace(/^(?:EUR|€)|(?:EUR|€)$/gi,'')
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2})(?:[.,]\d{1,2})?$/.test(v))return null
  const parts=v.match(/^(.*?)(?:[.,](\d{1,2}))?$/)
  if(!/^\d+$/.test(v)&&!parts[2])return null
  const amount=Number(parts[1].replace(/[.,]/g,''))*100+Number((parts[2]||'').padEnd(2,'0'))
  return Number.isSafeInteger(amount)&&amount<1e12?amount:null
}
const fields=[
  ['Proveedor','Supplier','proveedor|supplier|vendor'],
  ['Factura','Invoice','factura|invoice|invoice number|número de factura'],
  ['Fecha','Date','fecha|date'],
  ['Concepto','Description','concepto|description'],
  ['Base imponible','Net','base imponible|base|net|subtotal'],
  ['IVA','VAT','iva|vat'],
  ['Total','Total','total|total factura|grand total']
]
function parseInvoice(text){
  const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
  const values=fields.map(([,,names],i)=>{
    const matches=lines.map(line=>line.match(new RegExp('^(?:'+names+')\\s*:\\s*(.+)$','i'))).filter(Boolean)
    if(matches.length!==1)return null
    const v=matches[0][1].trim()
    if(i===2){
      const iso=v.replace(/^(\d{2})[/-](\d{2})[/-](\d{4})$/,'$3-$2-$1')
      if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)||!Number.isFinite(Date.parse(iso))||new Date(iso).toISOString().slice(0,10)!==iso)return null
      return iso
    }
    return i>3?cents(v):v
  })
  return {values,category:classify(values[3]||''),extra:lines.length!==7}
}
const samples=[
  ['Ruta Prado','RP-108','2026-11-12','Transporte urgente de mercancía','Urgent freight delivery','1.240,00','260,40','1.500,40'],
  ['Cajas Olmo','CO-274','2026-11-14','Cajas de cartón ondulado','Corrugated cardboard boxes','380,00','79,80','469,80'],
  ['Nube Local','NL-051','2026-11-18','Licencia de software','Software license','90,00','','108,90']
]
const get=id=>document.getElementById(id)
const input=get('invoiceText'), exportBtn=get('exportInvoice')
let selection=0,edited=false,record
function renderInvoice(){
  const en=document.documentElement.lang==='en', idx=en?1:0
  const money=n=>new Intl.NumberFormat(en?'en-IE':'es-ES',{style:'currency',currency:'EUR'}).format(n/100)
  const {values,category,extra}=parseInvoice(input.value)
  const missing=fields.filter((_,i)=>values[i]===null).map(f=>f[idx])
  const diff=values[6]-values[4]-values[5]
  const message=missing.length?(en?'Check missing, repeated or invalid fields — ':'Revisa los campos ausentes, repetidos o inválidos — ')+missing.join(', '):
    extra?(en?'Use only the seven fields shown.':'Usa solo los siete campos del ejemplo.'):
    diff?(en?'Difference between total and net plus VAT — ':'Diferencia entre el total y la suma de base e IVA — ')+money(diff):
    !category?(en?'Unknown or ambiguous description.':'Concepto desconocido o ambiguo.'):null
  const results=get('invoiceResults')
  results.replaceChildren()
  const headers=fields.map(f=>f[idx]).concat(en?'Suggested category':'Categoría sugerida')
  const data=values.map((v,i)=>v===null?'—':i>3?money(v):v).concat(category?.[en?'en':'es']||'—')
  headers.forEach((name,i)=>{
    const dt=document.createElement('dt'),dd=document.createElement('dd')
    dt.textContent=name
    dd.textContent=data[i]
    results.append(dt,dd)
  })
  get('verdict').textContent=message||(en?'Amounts match. Review the category before exporting.':'Los importes cuadran. Revisa la categoría antes de exportar.')
  get('verdict').classList.toggle('warn',!!message)
  exportBtn.disabled=!!message
  record=[headers,values.map((v,i)=>i>3&&v!==null?(v/100).toFixed(2).replace('.',en?'.':','):v).concat(data[7])]
}
function loadInvoice(i){
  const idx=document.documentElement.lang==='en'?1:0
  selection=i
  edited=false
  const [supplier,id,date,es,en,...prices]=samples[i]
  input.value=[supplier,id,date,idx?en:es,...prices].map((v,j)=>fields[j][idx]+': '+v).join('\n')
  document.querySelectorAll('[data-sample]').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
  renderInvoice()
}
document.querySelectorAll('[data-sample]').forEach((b,i)=>b.onclick=()=>loadInvoice(i))
input.oninput=()=>{edited=true;renderInvoice()}
get('lang').addEventListener('click',()=>edited?renderInvoice():loadInvoice(selection))
exportBtn.onclick=()=>{
  if(exportBtn.disabled)return
  const escape=v=>'"'+(/^[\s\uFEFF]*[=+@-]/.test(v)?"'":'')+String(v).replaceAll('"','""')+'"'
  const csv=record.map(row=>row.map(escape).join(';')).join('\r\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
  a.download='factura-eur.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
loadInvoice(0)
