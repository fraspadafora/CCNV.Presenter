import subprocess,time,shutil,glob
from playwright.sync_api import sync_playwright
D='/tmp/pdata_bg'; shutil.rmtree(D,ignore_errors=True)
s=subprocess.Popen(['node','/home/claude/ccnv.presenter/programma/server.js',D,'4698'],stdout=subprocess.DEVNULL); time.sleep(1.2); errs=[]
info="()=>{const t=[...document.querySelectorAll('.tiles .tile[data-bg] .sw>*')];return {tessere:t.length,video_in_pagina:document.querySelectorAll('video').length,con_immagine:t.filter(n=>n.style.backgroundImage||n.style.background).length,video_senza_anteprima:t.filter(n=>n.classList.contains('bg-th--v')&&!n.style.backgroundImage).length}}"
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--no-proxy-server'])
    pg=b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://127.0.0.1:4698'); pg.wait_for_timeout(1000)
    pg.click('.dock-tabs >> text=Sfondi') if pg.query_selector('.dock-tabs') else pg.click('text=Sfondi')
    pg.set_input_files('#bg-file',sorted(glob.glob('/tmp/tv/bg/*.mp4'))); pg.wait_for_timeout(1500)
    print('subito:', pg.evaluate(info))
    pg.wait_for_timeout(8000); print('dopo 8 s:', pg.evaluate(info))
    pg.click('[aria-label="Togli Sfondo 3 dagli sfondi"]'); pg.wait_for_timeout(600)
    print('dopo aver tolto uno:', pg.evaluate(info))
    pg.click('.tile[data-bg]:has-text("Sfondo 7")'); pg.wait_for_timeout(800)
    print('in onda:', pg.evaluate("()=>({video_in_pagina:document.querySelectorAll('video').length, tessera_corrente:document.querySelector('.tile.is-cur .nm').textContent})"))
    pg.evaluate("()=>{const t=document.querySelector('.tiles'); (t.closest('.dock-body')||t.parentElement).scrollTop=9999}")
    pg.screenshot(path='/tmp/tv/sfondi.png')
finally: s.terminate()
print('ERRORI',errs)
