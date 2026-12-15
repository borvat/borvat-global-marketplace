/** Check the offline finance worksheet from the repository root.
 * Usage: node check-wednesdays.mjs /path/to/BORVAT-Finance.html
 * The arithmetic check uses a cumulative cap independently of the implementation.
 */
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
const src=resolve(process.argv[2])
const bytes=await fs.readFile(src)
const hash=data=>createHash('sha256').update(data).digest('hex')
const rules=await fs.readFile('packages/markets/settlement.mjs')
assert.ok(bytes.includes(rules))
const env=process.env
const folder=env.WEDNESDAY_CAPTURES
const drivers=await import(pathToFileURL(resolve(env.PLAYWRIGHT_MODULE)))
const engine=env.BORVAT_TEST_BROWSER??'chromium'
const chromium=engine==='chromium'
const url=chromium?'http://127.0.0.1:49191/BORVAT-Finance.html':pathToFileURL(src).href
const browser=await drivers[engine].launch({headless:true,executablePath:chromium?env.CHROMIUM_PATH:env.BORVAT_TEST_EXECUTABLE})
const issues=[],errors=[],outbound=[],pages=[]
const full=env.OWNER_ONLY_FIRST!=='1'
try{
 if(folder)await fs.mkdir(folder,{recursive:true})
 const ctx=await browser.newContext({offline:true,timezoneId:chromium?'Europe/Amsterdam':engine==='firefox'?'Pacific/Honolulu':'Pacific/Kiritimati'})
 await ctx.route('**/*',r=>{
  if(r.request().isNavigationRequest()&&r.request().url().split('#')[0]===url){
    if(chromium)return r.fulfill({body:bytes,contentType:'text/html; charset=utf-8'})
    return r.continue()
  }
  outbound.push(new URL(r.request().url()).protocol)
  return r.abort()
 })
 if(chromium&&full)await ctx.addInitScript({path:env.AXE_MODULE})
 const p=await ctx.newPage()
 p.setDefaultTimeout(15000)
 p.on('pageerror',err=>errors.push(err.message.slice(0,150)))
 p.on('console',log=>{if(log.type()==='error')errors.push(log.text().slice(0,150))})
 const by=id=>p.locator('#'+id)
 await p.goto(url)
 assert.deepEqual(errors,[])
 assert.equal(await by('sum').getAttribute('data-cents'),'10000')
 assert.equal(await p.locator('html').getAttribute('lang'),'nl')
 const languages=['nl','ar','fr','de','en']
 const widths=full?[1440,1024,920,768,390,320]:[1440,320]
 for(const language of languages){
  await by('language').selectOption(language)
  assert.equal(await p.locator('html').getAttribute('dir'),language==='ar'?'rtl':'ltr')
  await by('reset').click()
  assert.equal(await by('held').getAttribute('data-cents'),'5000')
  assert.equal(await by('partner-money').getAttribute('data-cents'),'8000')
  await p.locator('[data-case=after]').click()
  assert.equal(await by('paid').getAttribute('data-cents'),'10000')
  assert.equal(await by('gap').getAttribute('data-cents'),'5000')
  const buttons=p.locator('#dates button')
  await buttons.last().click()
  assert.equal(await by('gap').getAttribute('data-cents'),'0')
  assert.equal(await buttons.last().getAttribute('data-cents'),'0')
  await by('outcome').selectOption('credited')
  assert.equal(await by('gap').getAttribute('data-cents'),'5000')
  assert.equal(await by('held').getAttribute('data-cents'),'0')
  assert.equal(await by('credited').getAttribute('data-cents'),'5000')
  await p.locator('[data-case=excess]').click()
  assert.equal(await by('gap').getAttribute('data-cents'),'2500')
  await buttons.nth(2).click()
  assert.equal(await by('gap').getAttribute('data-cents'),'0')
  assert.equal(await buttons.nth(2).getAttribute('data-cents'),'10000')
  await p.locator('[data-case=base]').click()
  assert.equal(await buttons.first().getAttribute('data-cents'),'5000')
  await by('delivery').selectOption('split')
  assert.equal(await buttons.first().getAttribute('data-cents'),'2500')
  assert.equal(await buttons.nth(1).getAttribute('data-cents'),'2500')
  await by('delivery').selectOption('pickup')
  assert.equal(await by('sum').getAttribute('data-cents'),'0')
  await by('reset').click()
  for(const width of widths){
   await p.setViewportSize({width,height:width>920?1050:850})
   await p.evaluate(()=>document.fonts.ready)
   const key=language+'-'+width
   const layout=await p.evaluate(()=>{
    const o=[...document.querySelectorAll('h1,h2,#dates button,dd,dt,button,legend,label,select,.case b,#value,#paid,#partner-money,#sum')].
    filter(n=>n.getClientRects().length&&n.scrollWidth>n.clientWidth+2&&!n.classList.contains('vh')).map(n=>n.id||n.textContent.slice(0,20))
    const clip=[...document.querySelectorAll('select')].map(n=>{
      const s=getComputedStyle(n),c=document.createElement('canvas').getContext('2d')
      c.font=[s.fontWeight,s.fontSize,s.fontFamily].join(' ')
      return [n.id,Math.ceil(Math.max(...Array.from(n.options,k=>c.measureText(k.textContent).width))+parseFloat(s.paddingLeft)+parseFloat(s.paddingRight)+19-n.clientWidth)]
    }).filter(([,v])=>v>1)
    const [head,button]=['.eyebrow','.top button'].map(s=>document.querySelector(s).getBoundingClientRect())
    return {o,clip,excess:Math.max(0,document.documentElement.scrollWidth-window.innerWidth),
     missing:[...document.querySelectorAll('[data-w]')].filter(el=>!el.textContent.trim()).length}
   })
   if(layout.o.length||layout.clip.length||layout.excess||layout.missing)issues.push([key,layout])
   if(chromium&&full&&[320,1440].includes(width)){
    const axe=await p.evaluate(async()=>(
      await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.map(n=>n.target).slice(0,4)]))
    if(axe.length)issues.push([key,axe])
   }
   if(folder&&[320,390,1440].includes(width))await p.screenshot({path:join(folder,key+'.jpg'),fullPage:true,quality:84})
   pages.push(key)
  }
  if(folder&&chromium){
    await p.evaluate(()=>document.querySelector('#rules').open=true)
    await p.pdf({path:join(folder,language+'.pdf'),printBackground:true,preferCSSPageSize:true})
    await p.evaluate(()=>document.querySelector('#rules').open=false)
  }
 }
 if(issues.length)console.error('layout',JSON.stringify(issues).slice(0,2000))
 if(!full){console.log('Draft layouts',pages.length,issues.length);assert.deepEqual(issues,[])}
 else{
  await p.goto(url+'#ar')
  await p.waitForFunction(()=>document.documentElement.lang==='ar')
  const totals=await p.evaluate(()=>{
   const el=k=>document.getElementById(k)
   const set=(name,val)=>el(name).value=String(val)
   const value=n=>Number(n.dataset.cents)
   const read=id=>value(el(id))
   const check=(valid,...detail)=>{if(!valid)throw Error(JSON.stringify(detail))}
   let cases=0,dates=0
   const first=[10000,7500,0,0]
   for(const [i,delivery] of ['sunday','split','monday','pickup'].entries()){
    const received=i===3?0:10000
    const due=[first[i],received,received,received]
    for(const late of [false,true])for(const outcome of ['open','credited','transit','dispute']){
     for(let amount=0;amount<=15000;amount+=500){
      set('delivery',delivery)
      el(late?'late':'early').checked=true
      set('outcome',outcome)
      set('amount',amount/100)
      el('amount').dispatchEvent(new Event('input',{bubbles:true}))
      const calendar=[...el('dates').children]
      check(calendar.length===4)
      const days=['2026-12-16','2026-12-23','2026-12-30','2027-01-06']
      let paid=0
      for(const [j,button] of calendar.entries()){
       button.click()
       check(button.dataset.day===days[j])
       const inactive=late&&j===0
       const expired=outcome==='open'&&j>=(late?3:2)
       const totalDebit=inactive||expired?0:amount
       const expected=Math.max(0,due[j]-paid-totalDebit)
       const uncovered=Math.max(0,paid+totalDebit-received)
       const credit=outcome==='credited'?totalDebit:0
       check(read('paid')===paid&&read('credited')===credit&&read('held')===totalDebit-credit&&read('gap')===uncovered&&value(button)===expected,
         i,late,outcome,j,amount,paid,credit,totalDebit-credit,uncovered,expected)
       check(read('partner-money')===8000)
       paid+=expected
       dates++
      }
      check(read('sum')===paid&&paid<=received)
      cases++
     }
    }
   }
   return {cases,dates}
  })
  assert.deepEqual(totals,{cases:992,dates:3968})
  assert.deepEqual(issues,[])
  assert.deepEqual(errors,[])
  assert.deepEqual(outbound,[])
  console.log(JSON.stringify({scope:'Local four-Wednesday illustration. Simulated observations only. Includes five language layouts and a cumulative-cap comparison.',
   ...totals,engine,version:browser.version(),sha256:hash(bytes),settlement:hash(rules),pages,scans:chromium?10:0,errors,outbound,issues,status:'PASS'},null,2))
 }
}finally{await browser.close()}
