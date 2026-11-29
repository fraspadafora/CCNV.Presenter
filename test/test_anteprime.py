import subprocess, time, shutil, json, os
from playwright.sync_api import sync_playwright
DATA='/tmp/pdata_t'; PORT=4694; M='/home/claude/tools/media/'
shutil.rmtree(DATA, ignore_errors=True)
def start(): return subprocess.Popen(['node','/home/claude/ccnv.presenter/programma/server.js',DATA,str(PORT)],stdout=subprocess.DEVNULL)
srv=start(); time.sleep(1.2); url='http://127.0.0.1:%d'%PORT; errs=[]
rows="()=>[...document.querySelectorAll('.sec--lib .row')].map(r=>{const t=r.querySelector('.lthumb'),i=t&&t.querySelector('img');return r.querySelector('.t').firstChild.textContent+' | '+(t?t.textContent.trim():'-')+' | img:'+(i?(i.complete&&i.naturalWidth>0?'ok '+i.naturalWidth:'in caricamento'):'no')})"
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--no-proxy-server'])
    pg=b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(url); pg.wait_for_timeout(900)
    pg.select_option('#lib-cat','*'); pg.wait_for_timeout(300)
    pg.set_input_files('#lib-media',[M+'Immagine di prova.png',M+'Video di prova.mp4',M+'Video lungo.mp4','/tmp/tv/m/Con copertina.mp3','/tmp/tv/m/Con copertina.flac',M+'Stereo di prova.mp3'])
    pg.wait_for_timeout(6000)
    for r in pg.evaluate(rows): print(' ',r)
    print('anteprime su disco', sorted(os.listdir(DATA+'/anteprime')))
    # rinomina
    pg.click('.sec--lib .row:has-text("Video lungo") >> [title="Rinomina"]'); pg.wait_for_timeout(200)
    print('dialogo:', pg.inner_text('dialog[open] .note'))
    pg.fill('#ren-name',''); pg.click('dialog[open] >> text=Salva'); print('vuoto:', pg.inner_text('dialog[open] .err'))
    pg.fill('#ren-name','Video della Pasqua 2026'); pg.press('#ren-name','Enter'); pg.wait_for_timeout(500)
    print('dopo rinomina:', [r.split(' | ')[0] for r in pg.evaluate(rows)])
    print('su disco:', [m['name'] for m in json.load(open(DATA+'/media.json'))])
    pg.screenshot(path='/tmp/tv/libreria.png')
    pg.click('.sec--lib .lthumb >> nth=0'); pg.wait_for_timeout(300)
    pg.close()
  srv.terminate(); time.sleep(.5); srv=start(); time.sleep(1.2)
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--no-proxy-server'])
    pg=b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
    reqs=[]; pg.on('request',lambda r: reqs.append(r.url) if '/anteprima' in r.url and r.method=='POST' else None)
    pg.goto(url); pg.wait_for_timeout(2500)
    print('dopo riavvio:'); [print(' ',r) for r in pg.evaluate(rows)]
    print('anteprime ricreate:', len(reqs))
    pg.select_option('#lib-cat','Video'); pg.wait_for_timeout(300)
    pg.click('.sec--lib .row:has-text("Video di prova") .row-main'); pg.wait_for_timeout(300)
    pg.click('.sec--lib .row:has-text("Video di prova") >> [title="Rinomina"]'); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/tv/rinomina.png')
finally:
  srv.terminate()
print('ERRORI', errs)
