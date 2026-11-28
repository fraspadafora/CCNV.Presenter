# Proietta e il programma di regia

Proietta e il programma di regia sono indipendenti: ognuno funziona anche se l'altro è spento.
La regia scarica la scaletta da Planning Center per conto suo; da Proietta riceve solo l'immagine (NDI) e, se vuole, lo stato di cosa è in onda.

## Uscita NDI

Si accende dalla regia di Proietta, riquadro **Proiezione e uscite → NDI per la regia**.

| Sorgente | Cosa contiene | Formato |
|---|---|---|
| `NOME-PC (Proietta - Schermo)` | Tutta la proiezione: sfondi, video, immagini, testo, logo | 1920×1080, BGRX, 25/30/50/60 fps |
| `NOME-PC (Proietta - Testo)` | Solo il testo, con fondo trasparente, da sovrapporre alle camere | 1920×1080, BGRA con alfa non premoltiplicato |

- Il nome `Proietta` si cambia nel pannello.
- L'immagine viene mandata a ritmo costante anche quando è ferma.
- **Audio** (facoltativo, solo sulla sorgente Schermo): il suono dei video in onda, stereo, 48 kHz, float. Non comprende i video di YouTube e i brani della scheda Audio. Va acceso solo se l'audio di Proietta non arriva già alla regia dal mixer, altrimenti si sente doppio.
- Serve la libreria NDI 6 o 5 sul computer di Proietta: si installa con NDI Tools (gratuito, da ndi.video). Senza, il pannello lo dice e il resto di Proietta funziona normalmente.
- Le impostazioni stanno in `dati/ndi.json`; all'avvio l'uscita NDI riparte da sola.

## Stato della proiezione

Sola lettura, dalla rete locale, sulla porta di Proietta (di solito 4680). Il PIN è facoltativo e si imposta nello stesso riquadro.

### HTTP

`GET http://IP-di-Proietta:4680/api/stato?pin=1234` (oppure intestazione `X-Proietta-Pin: 1234`). Con un PIN sbagliato risponde `401`.

### WebSocket (aggiornamenti in tempo reale)

Collegarsi a `ws://IP-di-Proietta:4680/ws` e mandare:

```json
{ "t": "hello", "view": "stato", "pin": "1234" }
```

Proietta risponde subito con lo stato e poi a ogni cambio:

```json
{ "t": "stato", "stato": { ... } }
```

Con un PIN sbagliato arriva `{ "t": "errore", "msg": "PIN mancante o sbagliato" }` e la connessione si chiude con codice 4001.

### Contenuto

```json
{
  "programma": "Proietta",
  "versione": "0.7",
  "ora": "2026-11-28T18:56:00.437Z",
  "aggiornato": "2026-11-28T18:55:49.860Z",
  "regiaAperta": true,
  "inOnda": "testo",
  "nero": false,
  "elemento": { "tipo": "canto", "titolo": "Luce del mattino", "categoria": "Canti", "slide": 1, "slideTotali": 1 },
  "testo": { "sezione": "Testo completo", "riferimento": null, "contenuto": "Quando il giorno si risveglia…" },
  "media": null,
  "sfondo": { "nome": "Alba", "tipo": "image" },
  "brano": null,
  "scaletta": { "titolo": "Culto di domenica", "prossimo": { "sezione": "Ritornello", "contenuto": "…" } }
}
```

| Campo | Valori |
|---|---|
| `inOnda` | `testo`, `video`, `immagine`, `youtube`, `sfondo` (solo sfondo), `vuoto`, `nero` |
| `elemento.tipo` | `canto`, `presentazione`, `bibbia`, `video`, `immagine`, `audio`, `youtube`, `intestazione` |
| `testo.riferimento` | il riferimento biblico (per esempio `Giovanni 3:16-17`) quando è un versetto |
| `media.inRiproduzione` | `true` se il video sta andando |
| `brano` | nome del brano della scheda Audio in riproduzione, altrimenti `null` |
| `regiaAperta` | `false` se la finestra di regia di Proietta è chiusa: lo stato potrebbe non essere aggiornato |

La regia deve trattare questi dati come un aiuto: se Proietta non risponde, continua con la propria scaletta.
