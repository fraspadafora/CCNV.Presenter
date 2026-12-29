# Proietta

Programma di proiezione per il culto, pensato per sostituire ProPresenter con le sole funzioni che servono: è più leggero e ha un flusso di lavoro simile.

- Testi dei canti (di solito tutto il testo in una slide, anche su due colonne) e presentazioni di testo, con font, sfondi immagine e video, logo della chiesa.
- Versetti biblici: inclusa la Riveduta (Luzzi); altre versioni si caricano da file (Zefania, OSIS, USFX, JSON, testo). Hanno un allineamento proprio, separato da quello dei canti (di serie a sinistra).
- Video, audio e YouTube in scaletta e in libreria, con anteprima (fotogramma del video, immagine, copertina dell’audio), nome modificabile e volume proprio per ogni file.
- Libreria ordinabile in ogni categoria: per nome, data di aggiunta, durata, tipo o dimensione.
- Uscita audio su qualsiasi scheda, anche Dante Virtual Soundcard in ASIO (solo Windows), con barre del livello e volume d’uscita generale con tasto Muto (vale anche per NDI).
- Ingresso da Dante (ASIO, solo Windows): livelli dei canali in arrivo e registrazione per prove, un file per canale, con il diario della proiezione.
- Uscita NDI per la regia: schermo intero e solo testo con trasparenza, con l'audio dei video (serve NDI Tools sul computer).
- Stato di cosa è in onda, leggibile in rete dal programma di regia (vedi `docs/integrazione-regia.md`).
- Schermo intero e solo testo come pagine web per vMix su un altro computer (`http://IP-del-computer:4680/#uscita` e `/#testo`), più una vista palco (`/#palco`).
- Scalette e canti da Planning Center, con allineamento della libreria e pulsante «⟳ Aggiorna» nella scaletta collegata.

## Scaricare e installare

Scarica l'ultima versione dalla pagina **Releases** del repository.

**Windows**
1. Estrai `Proietta-<versione>-Windows.zip` in una cartella dove puoi scrivere, per esempio `C:\Proietta` (non in "Programmi").
2. Apri `Proietta.exe`. Se compare "PC protetto da Windows", scegli "Ulteriori informazioni" e poi "Esegui comunque".
3. Quando il firewall lo chiede, consenti l'accesso sulle reti private: serve per vMix.

**Mac (Apple Silicon)**
1. Estrai `Proietta-<versione>-Mac.tar.gz` in `Applicazioni` del tuo utente.
2. L'app non è firmata da Apple. Se macOS dice che è danneggiata, da Terminale:
   ```
   xattr -cr ~/Applications/Proietta
   codesign --force --deep --sign - ~/Applications/Proietta/Proietta.app
   ```

## Aggiornare

Dalla versione 0.9 Proietta si aggiorna da solo, in **Strumenti → Programma**:
1. all'avvio controlla se c'è una versione nuova e lo segnala in alto a destra («Nuova versione …»);
2. **Scarica e prepara**: scarica il pacchetto dalla pagina Releases, ne controlla l'impronta e lo prepara accanto al programma (cartella `programma-nuovo`);
3. **Riavvia e aggiorna**: Proietta si chiude, scambia le cartelle e si riapre da solo in pochi secondi.

La versione di prima resta in `programma-precedente`: **Torna alla versione …** la rimette con un clic. Senza internet si usa **Aggiorna da file…** con un pacchetto già scaricato (il file `…-aggiornamento.zip` oppure lo zip completo). Il registro delle installazioni è in `dati/aggiornamento.log`.

La cartella `dati` (canti, scalette, file multimediali, impostazioni, logo, credenziali di Planning Center) non viene mai toccata: per una copia di sicurezza basta copiarla.

Serve che la cartella di Proietta sia scrivibile (non dentro «Programmi») e che il repository sia pubblico, perché il programma scarica le Release senza password.

**Aggiornare a mano** (installazioni fino alla 0.8.1): chiudi Proietta, rinomina la vecchia `programma` (per esempio `programma-vecchia`), estrai `Proietta-<versione>-aggiornamento.zip` al suo posto e riapri Proietta.

## Com'è fatto

| Percorso | Contenuto |
|---|---|
| `boot/` | Avvio dell'applicazione: cerca la cartella `programma` accanto all'app |
| `programma/main.js` | Finestre (regia e proiettore), permessi, motore audio ASIO |
| `programma/server.js` | Server locale (porta 4680) con archivio, file, Planning Center, collegamento in tempo reale |
| `programma/pco.js` | Planning Center Services: scalette, canti, testo senza accordi |
| `programma/strofa.js`, `strofa-host.js`, `strofa-segui.js`, `strofe.js` | Strofa in risalto: processo separato (onnxruntime) che riconosce la strofa cantata del canto in onda |
| `build/modello_strofa.py` | Prepara il modello della strofa in risalto (da Whisper base, licenza MIT) |
| `programma/asio-host.js`, `asio-worker.js` | Processo audio separato che manda il suono alla scheda ASIO (RtAudio tramite audify) |
| `programma/ndi.js`, `ndi-worker.js` | Uscita NDI: collegamento alla libreria NDI installata (tramite koffi) e invio dei fotogrammi |
| `docs/integrazione-regia.md` | Come il programma di regia riceve NDI e lo stato della proiezione |
| `programma/web/index.html` | Tutta l'interfaccia: regia, uscita, solo testo, palco |
| `programma/asio/win32-x64/` | Componente ASIO per Windows e librerie Visual C++ |
| `test/` | Prove automatiche (browser con Playwright, Electron con xvfb, Planning Center finto) |
| `build/` | Script per creare i pacchetti |

Per provarlo senza pacchetti: `node programma/server.js ./dati 4680` e apri `http://127.0.0.1:4680` in Chrome.

Per creare i pacchetti: `cd build && npm install && ./pacchetti.sh` (serve `zip`).

## Componenti di terze parti

- Electron (MIT), ws (MIT), koffi (MIT), audify e RtAudio (MIT, vedi `programma/asio/win32-x64/`), librerie Microsoft Visual C++ (ridistribuibili).
- NDI® è un marchio registrato di Vizrt NDI AB (https://ndi.video). La libreria NDI non è inclusa: si installa con NDI Tools.
- Font da Fontsource (SIL Open Font License).
- Bibbia Riveduta (Luzzi), di pubblico dominio, da open-bibles.
