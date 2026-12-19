**Correzioni**
- Uscita NDI più fluida: i fotogrammi del video passano da una piccola coda ed escono a ritmo costante. Prima ogni tanto, quando due fotogrammi arrivavano ravvicinati, uno si perdeva e in vMix il video scattava. Nelle prove: da circa 20 fotogrammi persi in più ogni 20 secondi a nessuno.
- Audio più robusto quando il computer è sotto sforzo (aprire Edge, Esplora file…): riserva più ampia nell'uscita audio e processo audio a priorità alta su Windows. È attivo di serie; si spegne in Strumenti → Audio → «Audio più robusto». Vale dal riavvio.

**Novità**
- Nel registro di Proietta ogni 30 secondi, mentre va un video in NDI, una riga dice quanti fotogrammi al secondo escono e quanti buchi ci sono. All'avvio, un'altra riga dice la riserva dell'uscita audio. Servono a controllare a distanza.

**Dalla 0.13.1**
- La scheda di un video, di un audio o di un'immagine ora sta tutta nell'area centrale, senza scorrere: con spazio in larghezza l'anteprima è a sinistra e i comandi a destra; in uno spazio stretto si mettono in colonna, e l'anteprima si rimpicciolisce per lasciare i comandi in vista.
- La spiegazione e i dati della libreria (nome, categoria, «Togli dalla libreria») sono in «Dettagli e libreria», chiuso di serie. Proietta ricorda se lo lasci aperto.

**Dalla 0.13**
- Scaletta da Planning Center: sopra la scaletta c'è un riquadro con il nome del servizio scelto, la data e il titolo. «⟳ Aggiorna», lì accanto, scarica le modifiche proprio di quel servizio.
- Anteprima dei video al centro: 6 fotogrammi lungo il video, con il minuto di ciascuno; l'immagine grande scorre da sola fra i fotogrammi. Passando sopra un fotogramma, o cliccandolo, lo vedi in grande.
- Mentre un video o un brano è in onda, sul monitor della regia vedi il tempo trascorso, il totale e quanto manca (in giallo). Il tempo che manca compare anche nella scheda del video e nella barra dell'audio.
- Sul monitor della regia, durante un video, il pulsante «▶ Anteprima ferma» fa scorrere il video anche lì; «■ Ferma l'anteprima» torna all'immagine ferma. La scelta di partenza resta in Strumenti → Aspetto → «Monitor della regia».

**Dalla 0.12**
- Meno lavoro per il computer mentre va un video:
  - nel monitor della regia il video in onda resta un'immagine ferma quando la finestra del proiettore è aperta, così il video non viene decodificato una volta in più (si cambia in Strumenti → Aspetto → «Monitor della regia»);
  - l'uscita NDI non copia più ogni fotogramma due volte;
  - quando l'immagine è ferma, NDI la ripete 2 volte al secondo invece di 30.
- Accanto alle barre del livello audio c'è il valore del picco in dB, per ciascun canale: giallo da -6 dB, rosso da -1 dB.
- Scheda Audio:
  - il tono di prova si può togliere con la ×, e rimettere con «Rimetti il tono di prova»;
  - «Riproduzione» sceglie cosa succede alla fine di un brano: un brano e basta, tutta la lista una volta, ripeti il brano, ripeti tutta la lista, oppure casuale senza fermarsi.

**Dalla 0.11.2**
- La scheda «Ingressi Dante» ora si chiama «Suggeritore Canti», con il suggeritore in cima e sotto l'ingresso da Dante e la registrazione.

**Dalla 0.11 e 0.11.1**
- Suggeritore delle canzoni (Strumenti → Suggeritore Canti → «Accendi il suggeritore»): ascolta le voci da Dante e, quando riconosce un canto della libreria, mostra una fascia gialla in cima alle slide con il titolo e il pulsante «Apri le slide» (tasto S). Se il canto non è in scaletta, «Apri e aggiungi alla scaletta». Non manda mai niente in onda. Il canto riconosciuto è evidenziato anche nella scaletta; in alto compare «Suggeritore · ascolto», oppure «in pausa (predica)» quando parla il pastore. Si spegne con lo stesso pulsante.
- Il riconoscimento lavora sul computer, senza internet durante il culto. La prima volta prepara il modello (60 MB): lo prende dalla cartella Download se c'è già, altrimenti lo scarica.
- Registrazione programmata, una volta sola: in Strumenti → Suggeritore Canti scegli data e orari; a quell'ora Proietta accende l'ascolto e registra da solo, alla fine si ferma e la programmazione si chiude senza ripetersi. Se la fermi a mano non riparte.
- Ogni 30 secondi Proietta scrive lo stato dell'ingresso e della registrazione (con i livelli di ogni canale) in dati\registrazioni\stato.json, per il controllo a distanza.

**Dalla 0.10.1 e 0.10.2**
- Scheda «Ingressi Dante» separata dalla scheda Audio; ingresso anche con Dante Virtual Soundcard in modalità Windows (WDM).

**Dalla 0.10**
- Ingresso da Dante, in Strumenti → Audio: Proietta ascolta i canali che arrivano a Dante Virtual Soundcard (in ASIO), con una barra del livello per ogni canale, un nome e un ruolo (voce, pastore, mix completo). Uscita e ingresso usano la stessa connessione alla scheda, come chiede ASIO.
- «● Registra per prove»: registra ogni canale scelto in un file a parte (16 kHz, circa 115 MB l'ora per canale) in dati\registrazioni, insieme al diario di cosa è andato in onda. Serve per preparare il suggeritore dei canti.
- L'ingresso riparte da solo all'avvio; se il disco è quasi pieno la registrazione si ferma da sola.

**Correzioni 0.10**
- NDI: l'immagine esce sempre a 1920×1080 anche su Windows (prima a volte 1924×1086).
- NDI: se dopo un riavvio veloce la sorgente non si crea subito, Proietta riprova da solo.
