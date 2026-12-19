import sys, json, os, subprocess, time, shutil, urllib.parse
from playwright.sync_api import sync_playwright
M='/home/claude/tools/media/'; DATA='/tmp/pdata5'; PORT=4691
shutil.rmtree(DATA, ignore_errors=True)
env=dict(os.environ, PROIETTA_PCO_BASE='http://127.0.0.1:4698/services/v2', PROIETTA_PCO_GAP='5')
mock=subprocess.Popen(['node','/home/claude/app/test/mock_pco.js','4698'],stdout=subprocess.DEVNULL)
srv=subprocess.Popen(['node','/home/claude/ccnv.presenter/programma/server.js',DATA,str(PORT)],env=env,stdout=subprocess.DEVNULL)
time.sleep(1.2)
url='http://127.0.0.1:%d'%PORT; errs=[]
ip=[l for l in subprocess.check_output(['hostname','-I']).decode().split() if not l.startswith('127.')][0]
kv=lambda k: json.load(open(DATA+'/archivio/'+k+'.json'))
def watch(pg,tag):
    pg.on('pageerror',lambda e:errs.append(tag+' PE '+str(e)))
    pg.on('response',lambda r: errs.append(tag+' 404 '+r.url) if r.status==404 else None)
    pg.on('console',lambda m: errs.append(tag+' CE '+m.text) if m.type=='error' and 'Failed to load resource' not in m.text and 'youtube' not in m.text.lower() and 'ytimg' not in m.text.lower() and 'ERR_' not in m.text else None)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required','--no-proxy-server'])
    ctx=b.new_context(viewport={'width':1440,'height':900}); pg=ctx.new_page(); watch(pg,'regia')
    pg.goto(url); pg.wait_for_timeout(900)
    box=lambda sel: pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect(); return [Math.round(r.width),Math.round(r.height)]}",sel)
    libRows=lambda: pg.evaluate("()=>[...document.querySelectorAll('.sec--lib .row')].map(r=>r.querySelector('.t').textContent.replace(/\\s+/g,' '))")
    cats=lambda: pg.evaluate("()=>[...document.querySelectorAll('#lib-cat option')].map(o=>o.textContent)")
    toast=lambda: pg.inner_text('.toast')

    # ---- 1. bordi trascinabili
    print('1 misure iniziali side', box('.side'), 'right', box('.right'), 'dock', box('.dock'), 'lib', box('.sec--lib'))
    def drag(sel,dx,dy):
        r=pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]}",sel)
        pg.mouse.move(r[0],r[1]); pg.mouse.down(); pg.mouse.move(r[0]+dx/2,r[1]+dy/2); pg.mouse.move(r[0]+dx,r[1]+dy); pg.mouse.up(); pg.wait_for_timeout(350)
    drag('.split--side',120,0); drag('.split--right',-90,0); drag('.split--dock',0,-140); drag('.split--lib',0,-100)
    print('  dopo il trascinamento side', box('.side'), 'right', box('.right'), 'dock', box('.dock'), 'lib', box('.sec--lib'), '| salvate', kv('ui').get('sizes'))
    drag('.split--side',900,0); print('  limite side', box('.side')[0], '(42% di 1440 =', round(1440*.42),')')
    pg.reload(); pg.wait_for_timeout(800); print('  dopo ricarica side', box('.side')[0], 'dock', box('.dock')[1])
    pg.dblclick('.split--side'); pg.wait_for_timeout(300); pg.focus('.split--dock'); pg.keyboard.press('ArrowUp'); pg.wait_for_timeout(300)
    print('  doppio clic riporta side a', box('.side')[0], '| freccia su sul bordo strumenti', box('.dock')[1], '| in onda invariato', pg.inner_text('.tally'))
    pg.screenshot(path='/home/claude/tools/shots/v5-bordi.png')

    # ---- 2. libreria: categorie
    print('2 categorie', cats(), '| pulsanti', pg.inner_text('.lib-btns').replace('\n',' | '), '| righe', libRows())
    pg.select_option('#lib-cat','+'); pg.wait_for_timeout(200); pg.fill('#cat-name','canti'); pg.click('dialog[open] >> text=Salva'); print('  nome doppio:', pg.inner_text('dialog[open] .err'))
    pg.fill('#cat-name','Annunci'); pg.click('dialog[open] >> text=Salva'); pg.wait_for_timeout(300)
    print('  creata', pg.input_value('#lib-cat'), '| pulsanti', pg.inner_text('.lib-btns').replace('\n',' | '), '| vuota:', pg.inner_text('.sec--lib .empty')[:40], '| matita visibile', pg.is_visible('.lib-cat .ic'))
    pg.click('.lib-btns >> text=+ Presentazione'); pg.wait_for_timeout(200)
    print('  editor', pg.inner_text('#ed-h'), '| categoria', pg.input_value('#ed-cat'), '| impaginazione', pg.input_value('#ed-layout'), '| testo vuoto', pg.input_value('#ed-text')=='')
    pg.fill('#ed-title','Benvenuti'); pg.fill('#ed-text','Benvenuti al culto\ndi domenica\n\nSpegnete i telefoni\n\nIl bar apre alle 12'); pg.click('dialog[open] >> text=Salva'); pg.wait_for_timeout(400)
    print('  salvata:', toast(), '| righe', libRows(), '| slide', pg.evaluate("()=>[...document.querySelectorAll('.thumb')].map(t=>t.querySelector('.l').textContent+': '+t.querySelector('.st-inner').textContent.replace(/\\n/g,' / '))"), '| sub', pg.inner_text('.item-h .sub'))
    lib=kv('lib'); bv=[x for x in lib if x['title']=='Benvenuti'][0]; print('  su disco', bv['cat'], bv['layout'], bv['sections'], '| cats', kv('cats'))
    pg.click('.item-h >> text=Aggiungi alla scaletta'); pg.wait_for_timeout(300); print('  in scaletta', [r for r in pg.evaluate("()=>[...document.querySelectorAll('.sec--pl .row .t')].map(t=>t.textContent)") if 'Benvenuti' in r])
    pg.click('.thumb[data-idx="1"]'); pg.wait_for_timeout(300); print('  in onda', pg.inner_text('.mon-lab'), '|', pg.inner_text('.mon .st-inner'))
    # riapro: il testo torna senza intestazioni; cambio categoria con una nuova dal dialogo
    pg.click('.item-h >> text=Modifica'); pg.wait_for_timeout(200); print('  riaperta: testo', repr(pg.input_value('#ed-text')[:40]), pg.inner_text('#ed-h'))
    pg.select_option('#ed-cat','+'); pg.fill('#ed-catnew','Eventi'); pg.click('dialog[open] >> text=Salva'); pg.wait_for_timeout(300)
    print('  spostata in', pg.input_value('#lib-cat'), cats())
    # rinomina ed eliminazione categoria
    pg.click('.lib-cat .ic'); pg.wait_for_timeout(200); pg.click('dialog[open] >> text=Elimina categoria'); print('  elimina non vuota:', pg.inner_text('dialog[open] .err'))
    pg.fill('#cat-name','Eventi speciali'); pg.click('dialog[open] >> text=Salva'); pg.wait_for_timeout(300); print('  rinominata', pg.input_value('#lib-cat'), [x['cat'] for x in kv('lib') if x['title']=='Benvenuti'], kv('cats'))
    pg.select_option('#lib-cat','Annunci'); pg.click('.lib-cat .ic'); pg.wait_for_timeout(200); pg.click('dialog[open] >> text=Elimina categoria'); pg.wait_for_timeout(300); print('  eliminata la vuota ->', pg.input_value('#lib-cat'), kv('cats'))

    # ---- 3. libreria: file e YouTube
    pg.select_option('#lib-cat','Video'); pg.wait_for_timeout(200); print('3 Video: pulsanti', pg.inner_text('.lib-btns').replace('\n',' | '), '|', pg.inner_text('.sec--lib .empty')[:50])
    pg.set_input_files('#lib-media',[M+'Video stereo.mp4',M+'Immagine di prova.png']); pg.wait_for_timeout(1500)
    print('  aggiunti:', toast(), '| righe', libRows(), '| scaletta invariata', len(pg.evaluate("()=>[...document.querySelectorAll('.sec--pl .row')].map(r=>1)")))
    print('  scheda', pg.inner_text('.item-h h1'), '|', [x.inner_text() for x in pg.locator('.item-h .btn, .media .btn').all()], '| categoria', pg.input_value('#med-cat'), [o for o in pg.evaluate("()=>[...document.querySelectorAll('#med-cat option')].map(o=>o.textContent)")])
    pg.click('.media-more > summary'); pg.wait_for_timeout(200)
    pg.fill('#med-name','Sigla iniziale'); pg.keyboard.press('Tab'); pg.wait_for_timeout(500); print('  rinominato', libRows(), [m['name'] for m in json.load(open(DATA+'/media.json'))])
    pg.select_option('#med-cat','Eventi speciali'); pg.wait_for_timeout(300); print('  spostato in', pg.input_value('#lib-cat'), libRows(), kv('mcat'))
    pg.click('.item-h >> text=Aggiungi alla scaletta'); pg.wait_for_timeout(300); print('  in scaletta', [r for r in pg.evaluate("()=>[...document.querySelectorAll('.sec--pl .row .t')].map(t=>t.textContent)") if 'Sigla' in r])
    pg.select_option('#lib-cat','Video'); pg.click('.lib-btns >> text=+ YouTube'); pg.fill('#yt-url','https://youtu.be/dQw4w9WgXcQ'); print('  yt pulsante', pg.inner_text('dialog[open] .btn--cue')); pg.click('dialog[open] .btn--cue'); pg.wait_for_timeout(500)
    print('  yt in libreria', libRows(), kv('yt')[0]['ytId'], '| scheda', pg.inner_text('.item-h h1'))
    pg.click('text=+ YouTube >> nth=0'); pg.fill('#yt-url','https://youtu.be/dQw4w9WgXcQ'); pg.click('dialog[open] .btn--cue'); pg.wait_for_timeout(400); print('  stesso link dalla scaletta: voci yt in libreria', len(kv('yt')))
    # stesso file aggiunto due volte dalla scaletta: non possibile via percorso nel browser (carica una copia), quindi provo l'API con il percorso
    r1=pg.evaluate("p=>fetch('/api/media/register?name=x.mp4',{method:'POST',headers:{'X-Proietta':'1','Content-Type':'application/json'},body:JSON.stringify({path:p})}).then(r=>r.json())",M+'Video di prova.mp4')
    r2=pg.evaluate("p=>fetch('/api/media/register?name=y.mp4',{method:'POST',headers:{'X-Proietta':'1','Content-Type':'application/json'},body:JSON.stringify({path:p})}).then(r=>r.json())",M+'Video di prova.mp4')
    print('  stesso percorso due volte: stessa voce', r1['id']==r2['id'])
    pg.select_option('#lib-cat','*'); pg.wait_for_timeout(200); print('  Tutto', libRows()); print('  conteggi', cats())
    pg.fill('#lib-q','telefoni'); pg.wait_for_timeout(200); print('  ricerca nel testo', libRows()); pg.fill('#lib-q','')
    # togli dalla libreria
    pg.select_option('#lib-cat','Immagini'); pg.set_input_files('#lib-media',M+'Immagine di prova.png'); pg.wait_for_timeout(900); print('  immagine aggiunta', libRows(), '| scheda', pg.inner_text('.item-h h1'))
    pg.click('.libbox >> text=Togli dalla libreria'); pg.click('.libbox >> text=Conferma'); pg.wait_for_timeout(400); print('  tolta immagine:', toast(), libRows(), [m['kind'] for m in json.load(open(DATA+'/media.json'))])
    pg.reload(); pg.wait_for_timeout(900); pg.select_option('#lib-cat','*'); print('  dopo ricarica', libRows(), '| file', sorted(os.listdir(DATA+'/archivio')))
    pg.screenshot(path='/home/claude/tools/shots/v5-libreria.png')

    # ---- 4. logo
    o1=ctx.new_page(); watch(o1,'uscita'); o1.goto(url+'/#uscita'); o1.wait_for_timeout(600)
    k1=ctx.new_page(); watch(k1,'testo'); k1.goto(url+'/#testo'); k1.wait_for_timeout(600)
    pg.bring_to_front(); pg.click('#tab-logo'); pg.wait_for_timeout(200)
    logo=lambda page,sel='.stage': page.evaluate("s=>{const st=document.querySelector(s), l=st&&st.querySelector('.st-logo'), i=l&&l.querySelector('img'); if(!i) return null; const a=st.getBoundingClientRect(), r=i.getBoundingClientRect(); return {on:l.classList.contains('on'),pos:l.dataset.pos,h:Math.round(r.height/a.height*100),right:Math.round((a.right-r.right)/a.height*100),bottom:Math.round((a.bottom-r.bottom)/a.height*100),left:Math.round((r.left-a.left)/a.height*100),top:Math.round((r.top-a.top)/a.height*100),op:getComputedStyle(l).opacity}}",sel)
    print('4 senza logo', pg.inner_text('.logo-prev'), logo(pg,'.mon .stage'))
    pg.set_input_files('#logo-file',M+'nota.txt'); pg.wait_for_timeout(400); print('  file sbagliato:', pg.inner_text('.dock .err'))
    pg.set_input_files('#logo-file',M+'Logo di prova.png'); pg.wait_for_timeout(900)
    print('  caricato: regia', logo(pg,'.mon .stage'), '| uscita', logo(o1), '| solo testo', logo(k1), '| file', [f for f in os.listdir(DATA) if f.startswith('logo')], kv('logo'))
    pg.click('.posgrid [data-pos="as"]'); pg.fill('#lg-size','20'); pg.dispatch_event('#lg-size','input'); pg.wait_for_timeout(500)
    print('  alto a sinistra, 20%: uscita', logo(o1))
    pg.click('.posgrid [data-pos="bc"]'); pg.wait_for_timeout(600); l=logo(o1); print('  basso al centro: sinistra', l['left'], 'destra', l['right'], 'basso', l['bottom'])
    pg.click('.dock .seg >> text=Solo con il testo'); pg.wait_for_timeout(500); a=logo(o1)['on']; pg.keyboard.press('Escape'); pg.wait_for_timeout(500); c=logo(o1)['on']
    print('  solo con il testo: con testo', a, '| senza testo', c)
    pg.click('.dock .seg >> text=Sempre'); pg.wait_for_timeout(300)
    pg.select_option('#lib-cat','*'); pg.locator('.sec--lib .row',has_text='Sigla iniziale').locator('.row-main').click(); pg.click('.media >> text=Manda in onda'); pg.wait_for_timeout(700); a=logo(o1)['on']
    pg.click('.dock >> text=Anche sopra video e immagini'); pg.wait_for_timeout(400); c=logo(o1)['on']; pg.click('.media >> text=Ferma'); pg.wait_for_timeout(300)
    print('  durante un video', a, '| con «anche sopra video»', c)
    pg.keyboard.press('b'); pg.wait_for_timeout(600); print('  schermo nero: velo', o1.evaluate("()=>getComputedStyle(document.querySelector('.st-black')).opacity"), 'sopra il logo', o1.evaluate("()=>{const s=document.querySelector('.stage'); return [...s.children].map(c=>c.className)}")); pg.keyboard.press('b')
    rn=ctx.new_page(); watch(rn,'rete'); rn.goto('http://%s:%d/#uscita'%(ip,PORT)); rn.wait_for_timeout(800); print('  da un altro computer', logo(rn), rn.evaluate("()=>fetch(document.querySelector('.st-logo img').src).then(r=>[r.status,r.headers.get('content-type')])")); rn.close()
    pg.bring_to_front(); pg.click('.dock >> text=Logo in onda'); pg.wait_for_timeout(400); print('  spento', logo(o1)); pg.click('.dock >> text=Logo in onda'); pg.wait_for_timeout(300)
    pg.screenshot(path='/home/claude/tools/shots/v5-logo.png'); o1.screenshot(path='/home/claude/tools/shots/v5-logo-uscita.png')
    pg.reload(); pg.wait_for_timeout(900); print('  dopo ricarica', logo(pg,'.mon .stage'))
    k1.close()

    # ---- 5. barre del livello
    lv=lambda: pg.evaluate("()=>[...document.querySelectorAll('.mbar i')].map(i=>parseFloat(i.style.getPropertyValue('--v'))||0).concat([document.querySelector('.meter').classList.contains('idle'),document.querySelector('.meter').hidden])")
    print('5 livello a riposo', lv())
    pg.click('#tab-audio'); pg.set_input_files('#au-file',[M+'Stereo di prova.mp3',M+'Canzone di prova.mp3']); pg.wait_for_timeout(900)
    pg.locator('.tracks .row',has_text='Stereo di prova').locator('.row-main').click(); pg.wait_for_timeout(1500)
    a=lv(); t=pg.evaluate("()=>document.querySelector('.au-time').textContent"); print('  brano stereo (S -6 dB, D -22 dB):', a, '| tempo', t)
    pg.fill('#au-vol','0.25'); pg.dispatch_event('#au-vol','input'); pg.wait_for_timeout(900); print('  volume a un quarto:', lv()); pg.fill('#au-vol','1'); pg.dispatch_event('#au-vol','input')
    pg.locator('.tracks .row',has_text='Canzone di prova').locator('.row-main').click(); pg.wait_for_timeout(1200); print('  brano mono: barre uguali', lv())
    pg.click('.dock >> text=Ferma'); pg.wait_for_timeout(2500); print('  fermo', lv())
    pg.select_option('#lib-cat','*'); pg.locator('.sec--lib .row',has_text='Sigla iniziale').locator('.row-main').click(); pg.click('.media >> text=Manda in onda'); pg.wait_for_timeout(1500)
    v=pg.evaluate("()=>{const x=document.querySelector('.mon video'); return [x.muted,x.paused,+x.currentTime.toFixed(1)]}"); print('  video nella regia (audio dalla regia):', lv(), v)
    main=ctx.new_page(); watch(main,'main'); main.goto(url+'/?main=1#uscita'); main.wait_for_timeout(600)
    pg.bring_to_front(); pg.click('.media >> text=Ricomincia'); pg.wait_for_timeout(1800)
    v=pg.evaluate("()=>{const x=document.querySelector('.mon video'); return x?[x.muted,x.paused]:(document.querySelector('.mon .mon-lite')?'anteprima ferma':null)}"); mv=main.evaluate("()=>{const x=document.querySelector('video'); return [x.muted,x.paused,+x.currentTime.toFixed(1)]}")
    print('  video con il proiettore (audio dal proiettore): regia', lv(), v, '| proiettore', mv)
    pg.click('#au-meter'); pg.wait_for_timeout(700); print('  barre spente:', lv(), kv('ui').get('meter'), '| il video continua', main.evaluate("()=>!document.querySelector('video').paused"))
    pg.click('#au-meter'); pg.click('.media >> text=Ricomincia'); pg.wait_for_timeout(1500); print('  riaccese:', lv())
    pg.click('.media >> text=Ferma'); main.close(); pg.wait_for_timeout(300)
    pg.screenshot(path='/home/claude/tools/shots/v5-livello.png')

    # ---- 6. allineamento con Planning Center
    pg.evaluate("()=>fetch('/api/settings',{method:'PUT',headers:{'X-Proietta':'1','Content-Type':'application/json'},body:JSON.stringify({pco:{appId:'app123',secret:'secret456'}})})"); pg.reload(); pg.wait_for_timeout(900)
    sync=lambda: (pg.click('#pco-link, #pco-cfg'), pg.wait_for_timeout(500), pg.click('#pco-sync'), pg.wait_for_function("()=>{const p=document.querySelector('dialog[open] progress'); return !!p&&p.hidden}",timeout=60000), pg.wait_for_timeout(300))
    info=lambda: {'stato':pg.inner_text('dialog[open] [role=status]'),'nuovi':len(pg.locator('.sync-list input').all()),'diversi':[(r.locator('strong').inner_text(), r.locator('[aria-pressed=true]').inner_text(), r.locator('.note').inner_text()[:58]) for r in pg.locator('.sync-row').all()],'note':[x.inner_text()[:110] for x in pg.locator('.sync-body > .note, .sync-body > .bar .note').all()],'riepilogo':pg.inner_text('.sync-body + .note')}
    subprocess.check_output(['curl','-s','http://127.0.0.1:4698/_busy?n=2'])
    t0=time.time(); sync(); i=info(); print('6 primo allineamento (%.1fs, con due «rallenta» da Planning Center)'%(time.time()-t0)); [print('   ',k,':',v) for k,v in i.items()]
    pg.click('.sync-row >> text=Confronta'); pg.wait_for_timeout(200); print('  confronto:', [x.inner_text() for x in pg.locator('.cmp h4').all()], '| righe evidenziate', pg.evaluate("()=>[...document.querySelectorAll('.cmp pre')].map(p=>p.querySelectorAll('.chg').length+'/'+p.children.length)"))
    pg.screenshot(path='/home/claude/tools/shots/v5-allinea.png')
    pg.uncheck('#sy-n0'); pg.wait_for_timeout(100); print('  tolto un nuovo:', pg.inner_text('.sync-body + .note'))
    pg.click('#sync-go'); pg.wait_for_timeout(600); lib=kv('lib'); by=lambda t:[x for x in lib if x['title']==t]
    print('  applicato:', toast(), '| canti in libreria', len([x for x in lib if x.get('cat','Canti')=='Canti']))
    print('  Roccia fedele: mia', by('Roccia fedele')[0]['sections'][0]['slides'][0][:22], by('Roccia fedele')[0]['pco'], '| Luce collegata', by('Luce del mattino')[0].get('pco'), '| locale intatto', by('Riempi questa casa')[0].get('pco'), '| presentazione intatta', by('Benvenuti')[0].get('pco'))
    print('  nascosto assente', by('Canto nascosto')==[], '| senza testo assente', by('Canto senza testo')==[], '| due arrangiamenti', by('Canto con due arrangiamenti')[0]['pco']['arr'], by('Canto con due arrangiamenti')[0]['sections'])
    sync(); i=info(); print('  secondo allineamento:'); [print('   ',k,':',v) for k,v in i.items()]
    pg.click('dialog[open] >> text=Rivedi quei canti'); pg.wait_for_timeout(300); print('  rivedo:', info()['diversi'])
    pg.click('.sync-row >> text=Prendi Planning Center'); pg.click('#sync-go'); pg.wait_for_timeout(500); lib=kv('lib'); print('  presa la versione di Planning Center:', toast(), by('Roccia fedele')[0]['sections'], by('Roccia fedele')[0]['pco'], by('Roccia fedele')[0]['author'])
    # cambia in Planning Center un canto mai toccato sul computer; modifico sul computer un altro canto
    subprocess.check_output(['curl','-s','http://127.0.0.1:4698/_edit?id=s2&lyrics='+urllib.parse.quote('Verse 1\nPrima riga corretta in Planning Center\nSeconda riga nuova')])
    pg.select_option('#lib-cat','Canti'); pg.locator('.sec--lib .row',has_text='Riempitivo 05').locator('.ic').first.click(); pg.wait_for_timeout(200)
    pg.fill('#ed-text','[Strofa 1]\nTesto del riempitivo 5 corretto da me'); pg.click('dialog[open] >> text=Salva'); pg.wait_for_timeout(300)
    sync(); i=info(); print('  terzo allineamento:'); [print('   ',k,':',v) for k,v in i.items()]
    pg.click('#sync-go'); pg.wait_for_timeout(500); lib=kv('lib'); print('  applicato:', toast(), '|', by('Canto nuovo da Planning Center')[0]['sections'], '|', by('Riempitivo 05')[0]['sections'][0]['slides'], by('Riempitivo 05')[0]['pco'].get('keep') is not None)
    sync(); i=info(); print('  quarto allineamento:', i['stato'], i['note'][:1], '| pulsante Applica visibile', pg.is_visible('#sync-go')); pg.click('dialog[open] >> text=Chiudi')
    # scaricare la scaletta dopo l'allineamento non crea doppioni
    n0=len(kv('lib')); pg.click('#pco-link, #pco-cfg'); pg.wait_for_timeout(600); pg.click('dialog[open] .verse[data-plan="p1"]'); pg.wait_for_timeout(1200); print('  scaletta dopo allineamento:', toast(), '| canti aggiunti', len(kv('lib'))-n0)
    print('  servizio collegato:', pg.inner_text('.pco-info').replace(chr(10),' | ')); pg.locator('.sec--pl').screenshot(path='/tmp/pco-info.png')
    # reset di Planning Center: annulla, scollega tenendo i canti, ricollega, scollega togliendo i canti
    plc=lambda: kv('pl'); npco=lambda: sum(1 for i in plc()['items'] if i.get('pcoItem'))
    print('  avviso data:', pg.is_visible('.pco-warn'), pg.inner_text('.pco-warn') if pg.is_visible('.pco-warn') else '')
    pg.click('#pco-reset'); pg.wait_for_timeout(200); print('  conferma reset:', pg.inner_text('.pco-ask').replace(chr(10),' | ')); pg.locator('.sec--pl').screenshot(path='/tmp/pco-reset.png')
    pg.click('.pco-ask >> text=Annulla'); pg.wait_for_timeout(200); print('  dopo Annulla: pulsanti', pg.is_visible('#pco-cfg'), '| collegata', bool(plc().get('pco')))
    n1=len(plc()['items']); p1=npco()
    pg.click('#pco-reset'); pg.click('#pco-reset-tieni'); pg.wait_for_timeout(500)
    print('  scollega e tieni:', toast(), '| voci', n1, '->', len(plc()['items']), '| ancora da PCO', npco(), '| collegata', bool(plc().get('pco')), '| riquadro', pg.inner_text('.pco-info').replace(chr(10),' | '))
    pg.click('#pco-link'); pg.wait_for_timeout(600); pg.click('dialog[open] .verse[data-plan="p1"]'); pg.wait_for_timeout(1200)
    n2=len(plc()['items']); p2=npco()
    pg.click('#pco-reset'); pg.click('#pco-reset-via'); pg.wait_for_timeout(500)
    print('  togli i canti:', toast(), '| voci', n2, '->', len(plc()['items']), '| da PCO prima', p2, 'dopo', npco(), '| collegata', bool(plc().get('pco')))
    pg.locator('.sec--pl').screenshot(path='/tmp/pco-dopo.png')
    pg.screenshot(path='/home/claude/tools/shots/v5-fine.png')
    b.close()
finally:
  srv.terminate(); mock.terminate()
print('ERRORS',json.dumps(errs,ensure_ascii=False,indent=1))
print('registro:', open(DATA+'/registro.txt').read()[-400:])
