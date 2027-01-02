**Controllo della memoria del PC.** Nel registro ora c'è quanta memoria riserva Proietta e quanta ne resta nel PC. Dopo l'avvio, e se la memoria sta per finire, scrive anche quali programmi ne usano di più (solo nome e quantità). Serve a capire da dove viene l'avviso «memoria esaurita» visto con Chrome il 2 gennaio.

**Dalla 0.20.1**

**Corretto:** il collegamento a ElevenLabs. Se la chiave viene rifiutata, Proietta prova anche il secondo modo di accesso previsto da ElevenLabs e, se non basta, «Prova» spiega il motivo: chiave non valida, permesso mancante o altro.

**Dalla 0.20.0**

**Togliere i versetti.** Il passo aperto dal suggeritore o dalla scheda Bibbia ora compare in cima alla scaletta, con il bordo tratteggiato: lo ritrovi anche dopo aver aperto un canto. «Togli tutti» (o la × nella scaletta) elimina il passo intero, «Tieni solo il …» lascia un versetto, la × su una slide toglie solo quella. Se un versetto è in onda chiede conferma. «Annulla» rimette le slide, ma non le rimanda in onda. Vale anche per i passi già messi in scaletta.

**Dalla 0.19.0**

**Confronto con ElevenLabs (facoltativo).** Nella scheda «Suggeritore Canti» si può inserire una chiave di ElevenLabs: il suo riconoscimento ascolta gli stessi canali in parallelo e annota canti e versetti che avrebbe proposto, con l'ora, in `dati/confronto`. In regia comandano sempre le proposte del computer. Se mancano internet o crediti si ferma solo il confronto. Mentre è acceso, l'audio di voci e pastore va ai server di ElevenLabs. Spento di serie.

**Corretto:** la lettura seguita e la strofa in risalto a volte si fermavano con «bad allocation» nel registro. Ora il calcolo usa blocchi di memoria più piccoli e, se la memoria non basta, riprova da solo.

**Dalla 0.18.0**

**Versetti riconosciuti durante la predica.** Con il suggeritore acceso, quando parla il pastore Proietta riconosce i versetti che nomina («Giovanni 3, versetto 16») o che legge, e li propone in cima alle slide. «Manda in onda» li proietta, «Apri» (tasto S) li prepara senza mandarli in onda, «In scaletta» li tiene per dopo. Niente va in onda da solo. Si spegne dalla scheda «Suggeritore Canti».

**Segui la lettura.** Quando un passo è in onda, la frase che si sta leggendo resta piena e il resto si attenua, in regia e in sala, come per le strofe. Sotto il monitor c'è scritto quale versetto si sta leggendo e quando premere Avanti. Se non è sicuro, il testo resta intero. Usa lo stesso pulsante di «Strofa in risalto».

Serve il ruolo «pastore» (o «mix») su almeno un canale.

**Dalla 0.17.0**

**Playlist di audio e video (nuovo)**
- Nella nuova scheda Playlist, accanto ad Audio, si preparano elenchi di brani, video e video di YouTube: si cercano in libreria o si aggiungono come file, e si riordinano.
- «Aggiungi tutta alla scaletta» li mette in fondo alla scaletta nell'ordine scelto, sotto un'intestazione con il nome della playlist.

**Categorie della libreria**
- Per ogni categoria si sceglie dove compare nell'elenco: sotto «Canti e presentazioni» o sotto «Video, audio e immagini». Si può cambiare quando si vuole con la matita accanto al nome.

**Dalla 0.16.4**
**Tasto destro nei campi di testo**
- Con il tasto destro del mouse si può tagliare, copiare, incollare e selezionare tutto in ogni campo di testo della regia, per esempio nell'indirizzo di un video di YouTube. Sul testo selezionato fuori dai campi compare «Copia».

**Dalla 0.16.3**
**Correzione: «Ricomincia» con i video di YouTube**
- Facendo ricominciare un video di YouTube già in onda, l'audio tornava all'uscita predefinita del computer. Ora resta sull'uscita scelta nella scheda Audio, per esempio Dante.

**Dalla 0.16.2**
**Correzione: audio dei video di YouTube**
- L'audio dei video di YouTube ora esce dall'uscita scelta nella scheda Audio, per esempio Dante in modalità Windows. Prima andava sempre all'uscita predefinita del computer.
- Se il video non riesce a usare quell'uscita, si sente da quella predefinita e la regia avvisa.
- Con un'uscita ASIO non cambia niente: YouTube suona ancora dall'uscita predefinita di Windows.

**Dalla 0.16.1**
**Registrazioni per le prove**
- Si possono programmare più registrazioni, ognuna in una data scelta: in Strumenti → Suggeritore Canti si aggiungono e si annullano una per una. Finita una, si passa alla data dopo; finito l'elenco non si registra più.
- Se fermi una registrazione a mano, quel giorno non riparte e le date dopo restano programmate.

**Dalla 0.16.0**
**Strofa in risalto (nuovo)**
- Con il testo intero di un canto in onda, Proietta ascolta le voci da Dante, riconosce la strofa che si sta cantando e la mette in risalto su tutti gli schermi: le altre si abbassano appena, con una dissolvenza lenta. Il testo non si sposta mai.
- Se non è sicuro, o se si parla, si vede tutto il canto come sempre.
- Si accende e si spegne con il pulsante «Strofa in risalto» sotto il monitor, che compare quando è in onda il testo intero di un canto e dice quale strofa ha riconosciuto. È accesa di serie. In Strumenti → Suggeritore Canti si regola quanto si abbassano le altre strofe.
- Funziona su Windows, con l'ingresso da Dante e almeno un canale «voce». Dopo l'aggiornamento scarica una volta sola il modello di riconoscimento (circa 110 MB); poi lavora senza internet.
- Provata sulla registrazione del 20 dicembre: accesa per circa 6 decimi del canto, strofa giusta circa 93 volte su 100. Gli errori sono quasi tutti pochi secondi di ritardo al cambio di strofa.

**Suggeritore Canti**
- Quando la strofa in onda è riconosciuta, il suggeritore ascolta ogni 20 secondi invece di 5: il computer lavora meno.

**Registro**
- La riga «carico» dice anche quanto lavora la strofa in risalto e per quanta parte del canto è stata accesa.

**Dalla 0.15.0**
**Meno lavoro per il computer**
- Avvio e apertura del proiettore molto più leggeri: la durata di video e brani si legge una volta sola e resta salvata. Prima ogni finestra riapriva tutti i video della libreria a ogni avvio. Al primo avvio di questa versione le durate si leggono in sottofondo, due file per volta.
- Lo sfondo video si ferma quando è coperto da un video, da un'immagine o dal nero, e riparte quando torna in vista.
- «Anteprima ferma» vale anche per gli sfondi in movimento: il monitor della regia mostra un'immagine ferma.
- NDI a riposo quando nessuno riceve la sorgente per 10 secondi. Appena vMix si collega riparte da solo, al punto giusto del video.

**Più sicurezza**
- Copia di sicurezza ogni giorno di canti, scaletta, sfondi ed elenco dei file, in `dati/copie` (le ultime 14). Se un file è rovinato, Proietta riprende da solo la copia più recente e lo dice; il file rovinato resta da parte.
- Se la registrazione si ferma da sola (disco quasi pieno, ingresso cambiato) compare un avviso, e la regia non mostra più «Registro». Con meno di 300 MB liberi non parte e spiega perché.

**Per capire come lavora**
- Nel registro c'è una riga «carico» al minuto quando si proietta: processore e memoria di ogni parte di Proietta e tempi del suggeritore.

**Dalla 0.14.8**
**Novità**
- Suggeritore Canti: nuova casella «Accendi il suggeritore all’avvio di Proietta», sotto il pulsante di accensione. Se è spuntata, il suggeritore parte da solo all'apertura di Proietta, insieme all'ascolto da Dante. Accendere o spegnere il suggeritore durante il culto non cambia questa scelta.

**Dalla 0.14.7**
**Correzioni**
- Canti con «Due colonne» che restavano su una sola colonna (per esempio Júbilo): succedeva quando tutto il testo è in un'unica sezione, come [Strofa 1]. Ora una sezione più lunga di metà testo si divide fra le colonne nei punti dove nel testo c'è una riga vuota.

**Dalla 0.14.6**
**Suggeritore Canti più veloce**
- Ascolta ogni 5 secondi invece di 10 (solo mentre le voci cantano). Se il computer è occupato, il giro dopo salta da solo e la proiezione non rallenta.
- I canti della scaletta (da Planning Center o aggiunti a mano) vengono riconosciuti prima: basta una riga lunga cantata bene.
- Se spegni il suggeritore mentre sta ascoltando, non compare più una proposta subito dopo.
- Meno proposte sbagliate: le righe molto brevi e le frasi comuni (per esempio «nel nome di Gesù») non bastano più da sole.
- Sul culto del 20 dicembre, con le trascrizioni fatte una finestra alla volta come in Proietta: ritardo medio dall'inizio del testo cantato da 31 a 26 secondi, e 15 secondi con i canti in scaletta (massimo 27). Nessuna proposta sbagliata, anche sui culti di novembre.
- Il modello di riconoscimento resta «base»: è il miglior compromesso sul computer della chiesa.

**Dalla 0.14.5**
**Suggeritore Canti (dopo le prove sul culto del 20 dicembre)**
- Va in pausa quando le voci non cantano, guardando i canali «voce»: prima durante la predica restava in ascolto, perché il pastore era più basso della soglia. Ora ascolta solo mentre si canta, e circa metà del culto resta in pausa.
- Se la pausa dura più di 2 minuti, il canto proposto si chiude: non resta in fascia per tutta la predica.
- Il volume per il riconoscimento non viene più alzato oltre +20 dB: i microfoni spenti non diventano rumore.
- Sul culto del 20 dicembre, simulato con il programma vero: 7 canti su 7 riconosciuti, più il canto finale, senza proposte sbagliate.

**Correzioni**
- Registrazione programmata: se la fermi a mano, non riparte nemmeno se Proietta si riavvia (per esempio dopo un aggiornamento). In Strumenti si legge «fermata a mano».

**Dalla 0.14.4**
**Correzioni**
- Scheda Sfondi: con tanti sfondi, scorrendo in basso tornava in cima quando cambiava il numero di colonne (anche solo per la barra di scorrimento). Ora resta dov'eri, sullo stesso sfondo; vale anche per le altre schede in basso.

**Dalla 0.14.3**
**Correzioni**
- «Audio più robusto» è spento di serie: con Dante Virtual Soundcard in modalità Windows l'audio di Proietta non usciva più su Dante. Resta in Strumenti → Audio come prova.

**Dalla 0.14.2**
**Correzioni**
- Nel titolo della finestra c'è solo la data di oggi (prima compariva anche il nome della scaletta, che di solito contiene un'altra data).

**Dalla 0.14.1**
**Novità**
- Più spazio in altezza: la barra in alto con «Proietta», la versione e il nome della scaletta non c'è più. Questi dati sono nella barra della finestra di Windows: «Proietta 0.14 · nome della scaletta · data di oggi» (la data si aggiorna da sola).
- Gli indicatori (Proiettore, Rete, Palco, NDI, Suggeritore) e l'orologio sono in cima alla colonna di destra, sopra il monitor.

**Dalla 0.14**
- Scaletta: «+ Intestazione», «+ File» e «+ YouTube» stanno in una sola fila sotto «Scaletta». Il pulsante «Planning Center» in alto non c'è più.
- Il riquadro Planning Center sopra la scaletta c'è sempre:
  - con un servizio collegato mostra nome, giorno e titolo, con «⟳ Aggiorna», «⚙ Configura» (account, servizio, scaletta) e «↺ Reset»;
  - senza servizio collegato c'è «Collega…».
- Avviso giallo se il giorno del servizio non è oggi («Questo servizio è di domenica 20 dicembre, oggi è sabato 19…»). Sparisce da solo quando il giorno combacia.
- «↺ Reset» scollega la scaletta da Planning Center, dopo una conferma dentro il riquadro: «Togli anche i canti dalla scaletta» (vanno via i canti e le intestazioni arrivati da Planning Center; restano le voci aggiunte a mano, e i canti restano in libreria) oppure «Scollega e tieni i canti».

**Dalla 0.13.3**
**Correzioni**
- Uscita NDI: ogni fotogramma del video parte appena è pronto. La coda a ritmo fisso della 0.13.2, sul PC Windows, restava indietro (il timer di Windows va a passi di circa 15 ms) e scartava qualche fotogramma; ora nessuno si perde.

**Dalla 0.13.2**
- Audio più robusto quando il computer è sotto sforzo (Strumenti → Audio → «Audio più robusto», attivo di serie, vale dal riavvio).
- Righe di controllo nel registro per l'NDI e per l'uscita audio.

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
