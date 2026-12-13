import subprocess,time,shutil,os,json,urllib.request
from playwright.sync_api import sync_playwright
D='/tmp/pdata_08'; shutil.rmtree(D,ignore_errors=True); PORT=4702; M='/tmp/tv/m8/'
env=dict(os.environ,PROIETTA_PCO_BASE='http://127.0.0.1:4699/services/v2',PROIETTA_PCO_GAP='5')
mock=subprocess.Popen(['node','/home/claude/ccnv.presenter/test/mock_pco.js','4699'],stdout=subprocess.DEVNULL)
srv=subprocess.Popen(['node','/home/claude/ccnv.presenter/programma/server.js',D,str(PORT)],env=env,stdout=subprocess.DEVNULL)
time.sleep(1.3); url='http://127.0.0.1:%d'%PORT; errs=[]
names="()=>[...document.querySelectorAll('.sec--lib .row')].map(r=>r.querySelector('.t').firstChild.textContent)"
subs="()=>[...document.querySelectorAll('.sec--lib .row .sub')].map(r=>r.textContent)"
toast=lambda pg: pg.evaluate("()=>{const t=document.querySelector('.toast');return t?t.textContent:''}")
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--no-proxy-server','--autoplay-policy=no-user-gesture-required'])
    pg=b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("(()=>{const A=window.Audio;window.__au=[];window.Audio=function(s){const a=new A(s);window.__au.push(a);return a;};window.Audio.prototype=A.prototype;})()")
    pg.goto(url); pg.wait_for_timeout(900)
    out=b.new_page(viewport={'width':960,'height':540}); out.on('pageerror',lambda e:errs.append('uscita '+str(e)))
    out.goto(url+'/#uscita'); out.wait_for_timeout(800)
    # --- ordinamento ---
    pg.select_option('#lib-cat','*'); pg.wait_for_timeout(200)
    for f in ['Breve intro.mp4','Zattera.png','Annuncio lungo.mp4','Canto di fondo.mp3']:
      pg.set_input_files('#lib-media',[M+f]); pg.wait_for_timeout(700)
    pg.select_option('#lib-cat','Video'); pg.wait_for_timeout(1500)
    for mode in ['nome','nomez','recenti','vecchi','lunghi','corti','grandi']:
      pg.select_option('#lib-sort',mode); pg.wait_for_timeout(150)
      print('Video ·',mode,':',pg.evaluate(names), pg.evaluate(subs) if mode in ('grandi','recenti') else '')
    pg.select_option('#lib-cat','*'); pg.wait_for_timeout(200)
    print('Tutto (ordine proprio):', pg.evaluate("()=>document.getElementById('lib-sort').value"))
    pg.select_option('#lib-sort','tipo'); pg.wait_for_timeout(150); print('Tutto · tipo:', pg.evaluate(names))
    pg.select_option('#lib-sort','lunghi'); pg.wait_for_timeout(150); print('Tutto · lunghi:', pg.evaluate(names))
    pg.select_option('#lib-cat','Video'); pg.wait_for_timeout(200)
    print('Video ricorda:', pg.evaluate("()=>document.getElementById('lib-sort').value"))
    # --- volume ---
    pg.click('.sec--lib .row:has-text("Annuncio lungo") .row-main'); pg.wait_for_timeout(300)
    pg.click('text=Manda in onda'); pg.wait_for_timeout(1200)
    mv=lambda: pg.evaluate("()=>{const v=document.querySelector('.mon .st-video video');return v?[Math.round(v.volume*100)/100,v.muted]:null}")
    ov=lambda: [mv(),'uscita:']+[out.evaluate("()=>{const v=document.querySelector('.st-video video');return v?[Math.round(v.volume*100)/100,v.muted,!v.paused]:null}")]
    print('uscita all\'inizio:', ov())
    pg.fill('#out-vol','50'); pg.dispatch_event('#out-vol','input'); pg.wait_for_timeout(400); print('volume 50%:', ov(), pg.inner_text('.volrow .vol-pct'))
    pg.fill('#media-vol','40'); pg.dispatch_event('#media-vol','input'); pg.wait_for_timeout(400); print('file 40% x uscita 50%:', ov())
    pg.click('.vol-mute'); pg.wait_for_timeout(400); print('muto:', ov(), pg.inner_text('.volrow .vol-pct'), pg.get_attribute('.vol-mute','aria-pressed'))
    pg.screenshot(path='/tmp/tv/vol.png')
    pg.click('.vol-mute'); pg.wait_for_timeout(300); print('riattivato:', ov())
    # brano audio
    pg.select_option('#lib-cat','*'); pg.wait_for_timeout(200)
    pg.click('.sec--lib .row:has-text("Canto di fondo") .row-main'); pg.wait_for_timeout(300)
    pg.click('.media .bar >> text=Riproduci'); pg.wait_for_timeout(600)
    print('brano (uscita 50%):', pg.evaluate("()=>Math.round(window.__au[0].volume*100)/100"))
    pg.fill('#media-vol','80'); pg.dispatch_event('#media-vol','input'); pg.wait_for_timeout(200)
    print('brano file 80%:', pg.evaluate("()=>Math.round(window.__au[0].volume*100)/100"))
    # dopo ricarica: volumi salvati
    pg.wait_for_timeout(600); pg.reload(); pg.wait_for_timeout(1200)
    print('avvisi:', toast(pg)); print('dopo ricarica: uscita', pg.input_value('#out-vol'), '| file salvati', json.load(open(D+'/archivio/mvol.json')) if os.path.exists(D+'/archivio/mvol.json') else '?')
    # --- Planning Center ---
    print('pulsante Aggiorna senza collegamento visibile?', pg.is_visible('text=⟳ Aggiorna'))
    pg.evaluate("()=>fetch('/api/settings',{method:'PUT',headers:{'X-Proietta':'1','Content-Type':'application/json'},body:JSON.stringify({pco:{appId:'app123',secret:'secret456'}})})"); pg.reload(); pg.wait_for_timeout(900)
    pg.click('.sec--pl >> text=Planning Center'); pg.wait_for_timeout(700); pg.click('dialog[open] .verse[data-plan="p1"]'); pg.wait_for_timeout(1500)
    print('collegata:', toast(pg), '| pulsante visibile:', pg.is_visible('text=⟳ Aggiorna'))
    n0=pg.evaluate("()=>document.querySelectorAll('.sec--pl .row').length")
    pg.wait_for_timeout(3500)
    pg.click('text=⟳ Aggiorna'); pg.wait_for_timeout(1200); print('senza modifiche:', toast(pg))
    urllib.request.urlopen('http://127.0.0.1:4699/_extra').read()
    pg.wait_for_timeout(3500)
    pg.click('text=⟳ Aggiorna'); pg.wait_for_timeout(1500)
    print('con un canto in più:', toast(pg), '| righe', n0, '→', pg.evaluate("()=>document.querySelectorAll('.sec--pl .row').length"), '|', pg.evaluate("()=>[...document.querySelectorAll('.sec--pl .row .t')].map(x=>x.firstChild.textContent)"))
    pg.screenshot(path='/tmp/tv/pco.png')
finally:
  srv.terminate(); mock.terminate()
print('ERRORI',errs)
