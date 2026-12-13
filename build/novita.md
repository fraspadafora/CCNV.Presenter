**Novità**
- Gli ingressi da Dante hanno una scheda tutta loro, «Ingressi Dante», separata dalla scheda Audio (brani, video, uscita). Mentre registri, sulla scheda lampeggia un puntino rosso.
- Dante Virtual Soundcard funziona anche in modalità Windows (WDM): Proietta riconosce le coppie «DVS Receive» e le mostra come un'unica scheda «Dante Virtual Soundcard (Windows)». Alla prima apertura la propone da solo.

**Correzioni**
- L'elenco delle schede ASIO restava vuoto quando l'uscita audio era già aperta su ASIO.
- Nel registro una riga «ingresso: schede trovate …» aiuta a capire cosa vede il PC.

**Dalla 0.10**
- Ingresso da Dante, in Strumenti → Audio: Proietta ascolta i canali che arrivano a Dante Virtual Soundcard (in ASIO), con una barra del livello per ogni canale, un nome e un ruolo (voce, pastore, mix completo). Uscita e ingresso usano la stessa connessione alla scheda, come chiede ASIO.
- «● Registra per prove»: registra ogni canale scelto in un file a parte (16 kHz, circa 115 MB l'ora per canale) in dati\registrazioni, insieme al diario di cosa è andato in onda. Serve per preparare il suggeritore dei canti.
- L'ingresso riparte da solo all'avvio; se il disco è quasi pieno la registrazione si ferma da sola.

**Correzioni 0.10**
- NDI: l'immagine esce sempre a 1920×1080 anche su Windows (prima a volte 1924×1086).
- NDI: se dopo un riavvio veloce la sorgente non si crea subito, Proietta riprova da solo.
