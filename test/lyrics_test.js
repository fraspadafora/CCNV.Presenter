const {lyricsToSections}=require('../programma/pco.js');
const show=(n,t)=>{ console.log('---',n); lyricsToSections(t).forEach(s=>console.log('['+s.label+']', JSON.stringify(s.slides))); };
show('PCO lyrics con titoli', `VERSE 1
Prima riga del canto
Seconda riga del canto

Chorus 1
Ritornello riga uno
Ritornello riga due

Verse 2
Altra strofa qui
E continua così

Chorus 1
Ritornello riga uno
Ritornello riga due

Bridge
Ponte ponte
(x2)

Instrumental
`);
show('ChordPro con accordi', `{title: Prova}
{key: G}
Intro
[G] [D/F#] [Em7] [Cadd9]

Strofa 1
[G]Prima riga [D]del canto
Se[Em7]conda riga [C]qui

COLUMN_BREAK
Rit.
[C]Canta [G]con me
[D]Canta an[Em]cora

{comment: Bridge}
E [Am]Dio è [F]qui
`);
show('accordi su righe separate', `Verse
G        D/F#     Em
Tu sei qui con me
C            G
Non mi lascerai

Chorus:
Am   F   C   G
Santo santo sei
`);
show('senza titoli', `Riga uno
Riga due

Riga tre
Riga quattro`);
show('vuoto', '');
