import subprocess,time,shutil
from playwright.sync_api import sync_playwright
D='/tmp/pdata_09'; shutil.rmtree(D,ignore_errors=True)
s=subprocess.Popen(['node','/home/claude/ccnv.presenter/programma/server.js',D,'4703'],stdout=subprocess.DEVNULL); time.sleep(1.2); errs=[]
st="()=>[[...document.querySelectorAll('[aria-label=\"Versetti per slide\"] button')].map(b=>b.textContent+':'+b.getAttribute('aria-pressed')).join(' '), document.querySelector('.res-h') && document.querySelector('.res-h').textContent]"
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--no-proxy-server'])
    pg=b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://127.0.0.1:4703'); pg.wait_for_timeout(900)
    pg.click('#tab-bibbia'); pg.fill('#bib-q','Gv 3,16-21'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1500)
    print('predefinito:', pg.evaluate(st))
    pg.click('[aria-label="Versetti per slide"] >> text=1'); pg.wait_for_timeout(800)
    print('scelto 1:', pg.evaluate(st)); pg.reload(); pg.wait_for_timeout(1000)
    pg.click('#tab-bibbia'); pg.fill('#bib-q','Gv 3,16-21'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1500)
    print('dopo riavvio:', pg.evaluate(st))
    pg.click('[aria-label="Versetti per slide"] >> text=3'); pg.wait_for_timeout(800)
finally: s.terminate()
print('ERRORI',errs)
