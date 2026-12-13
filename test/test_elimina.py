import subprocess,time,shutil,json,os
from playwright.sync_api import sync_playwright
D='/tmp/pdata_10'; shutil.rmtree(D,ignore_errors=True); M='/home/claude/tools/media/'
s=subprocess.Popen(['node','/home/claude/ccnv.presenter/programma/server.js',D,'4705'],stdout=subprocess.DEVNULL); time.sleep(1.2); errs=[]
names="()=>[...document.querySelectorAll('.sec--lib .row')].map(r=>r.querySelector('.t').firstChild.textContent)"
pl="()=>[...document.querySelectorAll('.sec--pl .row .t')].map(x=>x.firstChild.textContent)"
row=lambda n: '.sec--lib .row:has-text("%s") .ic--del'%n
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--no-proxy-server'])
    pg=b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://127.0.0.1:4705'); pg.wait_for_timeout(900)
    pg.select_option('#lib-cat','*'); pg.wait_for_timeout(200)
    pg.set_input_files('#lib-media',[M+'Video di prova.mp4']); pg.wait_for_timeout(1200)
    pg.click('.lib-btns >> text=+ YouTube'); pg.fill('#yt-url','https://www.youtube.com/watch?v=dQw4w9WgXcQ'); pg.press('#yt-url','Enter'); pg.wait_for_timeout(800)
    print('libreria:', pg.evaluate(names)); print('scaletta:', pg.evaluate(pl))
    song=[n for n in pg.evaluate(names) if n in pg.evaluate(pl)][0]
    print('titolo pulsante:', pg.get_attribute(row(song),'title'))
    pg.click(row(song)); pg.wait_for_timeout(200); print('primo clic ->', pg.inner_text(row(song)))
    pg.screenshot(path='/tmp/tv/elimina.png',clip={'x':0,'y':480,'width':272,'height':420})
    pg.wait_for_timeout(4300); print('dopo 4 s senza conferma ->', pg.inner_text(row(song)), '| ancora in libreria', song in pg.evaluate(names))
    pg.click(row(song)); pg.wait_for_timeout(150); pg.click(row(song)); pg.wait_for_timeout(500)
    print('canto eliminato:', song not in pg.evaluate(names), '| tolto dalla scaletta:', song not in pg.evaluate(pl))
    vid=[n for n in pg.evaluate(names) if 'Video di prova' in n][0]
    pg.click(row(vid)); pg.wait_for_timeout(150); pg.click(row(vid)); pg.wait_for_timeout(600)
    print('video eliminato:', vid not in pg.evaluate(names), '| file nei dati:', os.listdir(D+'/media') if os.path.isdir(D+'/media') else [], '| media.json', json.load(open(D+'/media.json')))
    yt=[n for n in pg.evaluate(names) if n not in (song,vid) and 'Never' in n or 'YouTube' in n or 'dQw' in n]
    print('voce YouTube:', yt)
    if yt:
      pg.click(row(yt[0])); pg.wait_for_timeout(150); pg.click(row(yt[0])); pg.wait_for_timeout(500); print('youtube eliminato:', yt[0] not in pg.evaluate(names))
    pg.wait_for_timeout(600); pg.reload(); pg.wait_for_timeout(1000); pg.select_option('#lib-cat','*'); pg.wait_for_timeout(200)
    print('dopo ricarica:', pg.evaluate(names), '| scaletta', pg.evaluate(pl))
    print('avviso:', pg.evaluate("()=>{const t=document.querySelector('.toast');return t?t.textContent:''}"))
finally: s.terminate()
print('ERRORI',errs)
