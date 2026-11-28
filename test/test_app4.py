import sys, json, os, subprocess, time, shutil, socket
from playwright.sync_api import sync_playwright
M='/home/claude/tools/media/'; B='/home/claude/tools/bibtest/'; DATA='/tmp/pdata'; PORT=4690
shutil.rmtree(DATA, ignore_errors=True)
env=dict(os.environ, PROIETTA_PCO_BASE='http://127.0.0.1:4699/services/v2')
mock=subprocess.Popen(['node','/home/claude/app/test/mock_pco.js','4699'],stdout=subprocess.DEVNULL)
srv=subprocess.Popen(['node','/home/claude/ccnv.presenter/programma/server.js',DATA,str(PORT)],env=env,stdout=subprocess.DEVNULL)
time.sleep(1.2)
url='http://127.0.0.1:%d'%PORT; errs=[]
ip=[l for l in subprocess.check_output(['hostname','-I']).decode().split() if not l.startswith('127.')][0]
def watch(pg,tag):
    pg.on('pageerror',lambda e:errs.append(tag+' PE '+str(e)))
    pg.on('response',lambda r: errs.append(tag+' 404 '+r.url) if r.status==404 else None)
    pg.on('console',lambda m: errs.append(tag+' CE '+m.text) if m.type=='error' and 'Failed to load resource' not in m.text and 'youtube' not in m.text.lower() and 'ytimg' not in m.text.lower() and 'ERR_' not in m.text else None)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required','--no-proxy-server'])
    ctx=b.new_context(viewport={'width':1440,'height':900}); pg=ctx.new_page(); watch(pg,'regia')
    pg.goto(url); pg.wait_for_timeout(900)
    st=lambda page=pg: page.evaluate("""()=>({tally:document.querySelector('.tally')?.textContent, lab:document.querySelector('.mon-lab')?.textContent,
       rows:[...document.querySelectorAll('.side .sec--pl .row')].map(r=>r.querySelector('.t').textContent.replace(/\\s+/g,' ')+(r.classList.contains('is-live')?' [LIVE]':'')),
       hdr:[...document.querySelectorAll('.side .sec--pl .hdr input')].map(i=>i.value),
       media:(()=>{const v=document.querySelector('.mon .st-video > :not(.leaving)'); return v?{tag:v.tagName,muted:v.muted,paused:v.paused,t:v.currentTime!=null?+(+v.currentTime).toFixed(1):null,src:(v.src||'').slice(0,70)}:null})(),
       pills:[...document.querySelectorAll('.pill')].map(x=>x.textContent+(x.classList.contains('on')?'*':'')), ver:document.querySelector('.brand small')?.textContent,
       font:getComputedStyle(document.body).fontFamily.slice(0,16), fontsOk:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family+' '+f.weight).join(',')})""")
    out=lambda page: page.evaluate("""()=>({cls:document.body.className, text:(document.querySelector('.st-box:not(.leaving) .st-inner')?.textContent||'').slice(0,40),
       media:(()=>{const v=document.querySelector('.st-video > :not(.leaving)'); return v?{tag:v.tagName,muted:v.muted,paused:v.paused,t:v.currentTime!=null?+(+v.currentTime).toFixed(1):null,src:(v.src||'').slice(0,60)}:null})(), hudHidden:document.querySelector('.hud')?.hidden})""")
    s=st(); print('1 avvio', s['tally'], '|', s['ver'], '|', s['font'], s['fontsOk'], '| righe', len(s['rows']), s['pills'])
    pg.click('.thumb[data-idx="0"]'); pg.wait_for_timeout(400)
    o1=ctx.new_page(); watch(o1,'uscita'); o1.goto(url+'/#uscita'); o1.wait_for_timeout(700)
    print('2 uscita', out(o1)['text'], '| pills', st()['pills'])
    pg.bring_to_front(); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(500); print('3 avanti', st()['lab'], '->', out(o1)['text'])
    # persistenza
    pg.fill('#pl-title','Scaletta di prova'); pg.click('text=+ Intestazione'); pg.wait_for_timeout(600)
    print('4 file su disco', sorted(os.listdir(DATA+'/archivio')), json.load(open(DATA+'/archivio/pl.json'))['title'])
    # media
    pg.set_input_files('#pl-media',[M+'Video di prova.mp4',M+'Canzone di prova.mp3',M+'Immagine di prova.png',M+'nota.txt']); pg.wait_for_timeout(1500)
    print('5 media', pg.inner_text('.toast'), [r for r in st()['rows'] if 'prova' in r.lower()], 'reg', [(m['kind'],os.path.basename(m['path'])[13:]) for m in json.load(open(DATA+'/media.json'))])
    pg.locator('.side .sec--pl .row',has_text='Video di prova').locator('.row-main').click(); pg.click('.media >> text=Manda in onda'); pg.wait_for_timeout(1200)
    s=st(); print('6 video solo regia', s['tally'], s['media'], '| uscita', out(o1)['media'])
    main=ctx.new_page(); watch(main,'main'); main.goto(url+'/?main=1#uscita'); main.wait_for_timeout(900)
    s=st(); print('7 con proiettore: regia', s['media'] and s['media']['muted'], '| main', out(main)['media'], 'hud nascosto', out(main)['hudHidden'], '| pills', s['pills'])
    main.wait_for_timeout(3200); print('8 fine video', st()['tally'], out(main)['media'], out(o1)['media'])
    pg.bring_to_front(); pg.locator('.side .sec--pl .row',has_text='Immagine di prova').locator('.row-main').click(); pg.click('.media >> text=Manda in onda'); pg.wait_for_timeout(500)
    s=st(); print('9 immagine', s['tally'], s['media'] and s['media']['tag'], '| main', out(main)['media'] and out(main)['media']['tag'], '| pulsanti', [x.inner_text() for x in pg.locator('.media .btn').all()])
    pg.click('.media >> text=Togli'); pg.wait_for_timeout(300); print('  tolta', st()['tally'])
    # youtube
    pg.click('text=+ YouTube'); pg.fill('#yt-url','ciao'); pg.click('text=Aggiungi alla scaletta'); print('10 yt errore:', pg.inner_text('#yt-url ~ .err, dialog[open] .err'))
    pg.fill('#yt-url','https://youtu.be/dQw4w9WgXcQ?t=3'); pg.click('dialog[open] >> text=Aggiungi alla scaletta'); pg.wait_for_timeout(500)
    pg.click('.media >> text=Manda in onda'); pg.wait_for_timeout(800); s=st(); print('   yt live', s['tally'], s['media'], '| main', out(main)['media'])
    pg.click('.media >> text=Ferma'); pg.wait_for_timeout(300)
    main.close(); pg.wait_for_timeout(500); print('11 chiuso proiettore', st()['pills'])
    # ricarica della regia a metà: la proiezione resta
    pg.locator('.side .sec--pl .row',has_text='Luce del mattino').locator('.row-main').click(); pg.click('.thumb[data-idx="0"]'); pg.wait_for_timeout(300)
    before=out(o1)['text']; pg.reload(); pg.wait_for_timeout(900); s=st(); print('12 ricarica regia', s['tally'], s['lab'], '| uscita invariata', before==out(o1)['text'], '| righe', len(s['rows']), '| media', [r for r in s['rows'] if 'prova' in r.lower()])
    # bibbia
    pg.click('#tab-bibbia'); pg.fill('#bib-q','Ap 22,21'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1500)
    print('13 bibbia inclusa', pg.inner_text('.res-h strong'), '|', pg.inner_text('.verse span:last-child')[:40])
    pg.set_input_files('#bib-file',B+'zefania.xml'); pg.wait_for_timeout(3000); print('   import', pg.inner_text('.dock [role=status]'), sorted(os.listdir(DATA+'/bibbie'))[:1][0][-5:], os.path.getsize(DATA+'/bibbie/'+os.listdir(DATA+'/bibbie')[0])//1000,'KB')
    pg.reload(); pg.wait_for_timeout(800); pg.click('#tab-bibbia'); pg.fill('#bib-q','Giona 2,3'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1500)
    print('   dopo ricarica', pg.evaluate("()=>document.querySelector('#bib-ver').selectedOptions[0].textContent"), pg.inner_text('.res-h strong'))
    # font
    pg.click('#tab-aspetto'); pg.set_input_files('#th-fontfile',M+'Font Di Prova.woff2'); pg.wait_for_timeout(900)
    print('14 font', pg.evaluate("()=>[document.querySelector('#th-font').value, document.fonts.check('700 20px \"Font Di Prova\"')]"), '| uscita', o1.evaluate("()=>[getComputedStyle(document.querySelector('.stage')).getPropertyValue('--ff').slice(0,16), document.fonts.check('700 20px \"Font Di Prova\"')]"))
    # sfondi
    pg.click('#tab-sfondi'); pg.set_input_files('#bg-file',[M+'Immagine di prova.png']); pg.wait_for_timeout(900); pg.click('.tile-w:last-of-type .tile'); pg.wait_for_timeout(400)
    print('15 sfondo', pg.evaluate("()=>document.querySelectorAll('.tile-w').length"), o1.evaluate("()=>document.querySelector('.st-bglayer')?.style.backgroundImage.slice(0,30)"), json.load(open(DATA+'/archivio/bgs.json')))
    # Planning Center
    pg.click('text=Planning Center'); pg.wait_for_timeout(500); print('16 pco aperto: credenziali visibili', pg.evaluate("()=>document.querySelector('.det').open"), '|', pg.inner_text('dialog[open] .verses'))
    pg.fill('#pco-id','app123'); pg.fill('#pco-secret','sbagliato'); pg.click('text=Salva e prova'); pg.wait_for_timeout(700); print('   errore', pg.inner_text('.det [role=status]'))
    pg.fill('#pco-secret','secret456'); pg.click('text=Salva e prova'); pg.wait_for_timeout(900)
    print('   ok', pg.inner_text('.det [role=status]'), '| tipi', pg.evaluate("()=>[...document.querySelectorAll('#pco-st option')].map(o=>o.textContent)"), '| scalette', [x.inner_text().replace('\n',' / ') for x in pg.locator('dialog[open] .verses .verse').all()])
    print('   segreto su disco', json.load(open(DATA+'/impostazioni.json'))['pco']['appId'], '| api non lo restituisce', 'secret456' not in pg.evaluate("()=>fetch('/api/settings',{headers:{'X-Proietta':'1'}}).then(r=>r.text())"))
    pg.click('dialog[open] .verse[data-plan="p1"]'); pg.wait_for_timeout(1200)
    s=st(); print('17 scaletta', pg.inner_text('.toast'), '| titolo', pg.input_value('#pl-title')); print('   intestazioni', s['hdr']); print('   righe', s['rows'])
    lib=json.load(open(DATA+'/archivio/lib.json')); rf=[x for x in lib if x['title']=='Roccia fedele']; nu=[x for x in lib if 'nuovo' in x['title']][0]; ac=[x for x in lib if 'accordi' in x['title']][0]
    print('   Roccia fedele: una sola', len(rf)==1, 'collegata', rf[0].get('pco'), 'testo locale', rf[0]['sections'][0]['slides'][0][:20])
    print('   nuovo:', [(x['label'],x['slides']) for x in nu['sections']]); print('   accordi:', [(x['label'],x['slides']) for x in ac['sections']])
    pg.locator('.side .sec--pl .row',has_text='Canto nuovo da Planning').locator('.row-main').click(); pg.wait_for_timeout(300); print('   slide', pg.evaluate("()=>[document.querySelectorAll('.thumb').length, document.querySelector('.thumb .st-inner').textContent.slice(0,60)]"))
    # aggiornamento: elemento locale in mezzo + canto aggiunto in PCO
    for _ in range(4):
        pg.locator('.side .sec--pl .row',has_text='Video di prova').locator('.row-main').click(); pg.locator('.side .sec--pl .row',has_text='Video di prova').locator('.ic').nth(0).click(); pg.wait_for_timeout(120)
    print('   prima', st()['rows'])
    subprocess.check_output(['curl','-s','http://127.0.0.1:4699/_extra'])
    pg.click('text=Planning Center'); pg.wait_for_timeout(600); print('18 riga collegamento', pg.inner_text('dialog[open] .bar')[:70].replace('\n',' '))
    pg.click('text=Aggiorna adesso'); pg.wait_for_timeout(1200); s=st(); print('   dopo aggiornamento', pg.inner_text('.toast')); print('   righe', s['rows'])
    # client di rete (non locale)
    r=ctx.new_page(); watch(r,'rete'); r.goto('http://%s:%d/'%(ip,PORT)); r.wait_for_timeout(800)
    print('19 rete', out(r)['cls'], out(r)['text'][:25], '| api', r.evaluate("()=>fetch('/api/kv/pl',{method:'PUT',headers:{'X-Proietta':'1','Content-Type':'application/json'},body:'{}'}).then(x=>x.status)"), r.evaluate("()=>fetch('/api/settings',{headers:{'X-Proietta':'1'}}).then(x=>x.status)"), '| boot', r.evaluate("()=>fetch('/api/boot').then(x=>x.json()).then(j=>[j.local,Object.keys(j.kv).length,j.media.length,j.out])"), '| pills', st()['pills'])
    print('   senza intestazione', pg.evaluate("()=>fetch('/api/settings').then(x=>x.status)"))
    pg.bring_to_front(); pg.screenshot(path='/home/claude/tools/shots/app4.png')
    b.close()
finally:
  srv.terminate(); mock.terminate()
print('ERRORS',json.dumps(errs,ensure_ascii=False,indent=1))
print('registro:', open(DATA+'/registro.txt').read()[-300:])
