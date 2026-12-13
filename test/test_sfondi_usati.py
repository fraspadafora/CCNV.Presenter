import subprocess,time,shutil,glob
from playwright.sync_api import sync_playwright
D='/tmp/pdata_11'; shutil.rmtree(D,ignore_errors=True)
s=subprocess.Popen(['node','/home/claude/ccnv.presenter/programma/server.js',D,'4707'],stdout=subprocess.DEVNULL); time.sleep(1.2); errs=[]
sec="()=>[...document.querySelectorAll('.panel .tiles')].map(g=>[...g.querySelectorAll('.tile[data-bg] .nm')].map(n=>n.textContent))"
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--no-proxy-server'])
    pg=b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://127.0.0.1:4707'); pg.wait_for_timeout(900); pg.click('#tab-sfondi'); pg.wait_for_timeout(300)
    pg.set_input_files('#bg-file',sorted(glob.glob('/tmp/tv/bg/*.mp4'))[:6]); pg.wait_for_timeout(2500)
    g=pg.evaluate(sec); print('prima di usarli: gruppi', len(g), '| titoli', [h.textContent for h in []], pg.evaluate("()=>[...document.querySelectorAll('.panel .out-h')].map(h=>h.textContent)"), '| tot', sum(len(x) for x in g))
    names=g[0]; print('nomi', names)
    use={'Sfondo 5':4, 'Bosco':6, 'Sfondo 2':2, 'Notte':1}
    for n,k in use.items():
      for i in range(k): pg.click('.panel .tile[data-bg]:has-text("%s")'%n); pg.wait_for_timeout(80)
    print('subito dopo i clic (ordine fermo):', pg.evaluate(sec)[0][:4])
    pg.click('#tab-bibbia'); pg.wait_for_timeout(200); pg.click('#tab-sfondi'); pg.wait_for_timeout(300)
    g=pg.evaluate(sec); print('titoli', pg.evaluate("()=>[...document.querySelectorAll('.panel .out-h')].map(h=>h.textContent)"))
    print('prima fila:', g[0], '| altri:', len(g[1]), '| doppioni:', set(g[0])&set(g[1]))
    print('colonne:', pg.evaluate("()=>getComputedStyle(document.querySelectorAll('.panel .tiles')[1]).gridTemplateColumns.split(' ').length"))
    pg.screenshot(path='/tmp/tv/sfondi-top.png')
    pg.wait_for_timeout(500); pg.reload(); pg.wait_for_timeout(1000); pg.click('#tab-sfondi'); pg.wait_for_timeout(300)
    print('dopo riavvio prima fila:', pg.evaluate(sec)[0])
    pg.set_viewport_size({'width':1000,'height':900}); pg.wait_for_timeout(800)
    g=pg.evaluate(sec); print('finestra stretta: prima fila', g[0], '| colonne', pg.evaluate("()=>getComputedStyle(document.querySelectorAll('.panel .tiles')[1]).gridTemplateColumns.split(' ').length"), '| totale', sum(len(x) for x in g))
finally: s.terminate()
print('ERRORI',errs)
