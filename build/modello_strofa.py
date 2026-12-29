#!/usr/bin/env python3
"""Prepara il modello della «strofa in risalto» partendo da Whisper base (OpenAI, licenza MIT) in versione ONNX a 8 bit
   del progetto sherpa-onnx (licenza Apache 2.0). La parte del testo viene adattata: niente trascrizione, restituisce i
   logaritmi delle probabilità dei soli pezzi di parola cercati («cerca»), così il programma confronta i versi del canto.
   Uso: modello_strofa.py cartella-di-uscita [archivio già scaricato] [--prova=file.wav: la voce di prova dell'archivio]"""
import hashlib, json, os, shutil, sys, tarfile, tempfile, urllib.request
import numpy as np, onnx
from onnx import TensorProto as TP, helper as h, numpy_helper as nh

URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-base.tar.bz2'
SHA = '911b2083efd7c0dca2ac3b358b75222660dc09fb716d64fbfc417ba6c99ff3de'
EMB = 'textDecoder.token_embedding.weight'


def testo(src, dst):
    m = onnx.load(src); g = m.graph
    for v in list(g.input) + list(g.output):          # memoria corta: basta la lunghezza della frase provata
        d = v.type.tensor_type.shape.dim
        if len(d) == 4 and d[2].dim_value == 448: d[2].dim_param = 'ctx'
    chi = lambda nome: next(n for n in g.node if nome in n.output)
    cast = chi('logits'); tr = chi(cast.input[0]); mm = chi(tr.input[0]); t2 = chi(mm.input[1]); stato = t2.input[0]
    for n in (cast, tr, mm, t2): g.node.remove(n)
    W = nh.to_array(next(i for i in g.initializer if i.name == EMB))
    for n in list(g.node):                            # tutti usano direttamente la tabella dei pezzi
        if n.op_type == 'Identity' and EMB in n.input:
            for q in g.node: q.input[:] = [EMB if x == n.output[0] else x for x in q.input]
            g.node.remove(n)
    g.initializer.remove(next(i for i in g.initializer if i.name == EMB)); g.initializer.append(nh.from_array(W.astype(np.float16), EMB + '16'))
    g.node.insert(0, h.make_node('Cast', [EMB + '16'], [EMB], to=TP.FLOAT))
    g.node.extend([h.make_node('Transpose', [EMB], ['embT'], perm=[1, 0]), h.make_node('MatMul', [stato, 'embT'], ['lg']),
                   h.make_node('LogSoftmax', ['lg'], ['lsm'], axis=-1), h.make_node('GatherElements', ['lsm', 'cerca'], ['lp'], axis=2)])
    g.input.append(h.make_tensor_value_info('cerca', TP.INT64, ['B', 'n', 'K']))
    del g.output[:]; g.output.append(h.make_tensor_value_info('lp', TP.FLOAT, None))
    open(dst, 'wb').write(m.SerializeToString(deterministic=True))


def main():
    arg = [a for a in sys.argv[1:] if not a.startswith('--')]; prova = next((a[8:] for a in sys.argv if a.startswith('--prova=')), None)
    out = arg[0]; os.makedirs(out, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        arc = arg[1] if len(arg) > 1 else os.path.join(tmp, 'w.tar.bz2')
        if len(arg) < 2: urllib.request.urlretrieve(URL, arc)
        sha = hashlib.sha256(open(arc, 'rb').read()).hexdigest()
        if sha != SHA: sys.exit('archivio diverso da quello previsto: ' + sha)
        with tarfile.open(arc) as t:
            for nome in ('base-encoder.int8.onnx', 'base-decoder.int8.onnx', 'base-tokens.txt'):
                open(os.path.join(tmp, nome), 'wb').write(t.extractfile('sherpa-onnx-whisper-base/' + nome).read())
        if prova:
            with tarfile.open(arc) as t: open(prova, 'wb').write(t.extractfile('sherpa-onnx-whisper-base/test_wavs/0.wav').read())
        shutil.move(os.path.join(tmp, 'base-tokens.txt'), os.path.join(out, 'strofa-pezzi.txt'))
        shutil.move(os.path.join(tmp, 'base-encoder.int8.onnx'), os.path.join(out, 'strofa-ascolto.onnx'))
        testo(os.path.join(tmp, 'base-decoder.int8.onnx'), os.path.join(out, 'strofa-testo.onnx'))
    elenco = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'programma', 'strofa-modello.json')
    r = [{'name': n, 'size': os.path.getsize(os.path.join(out, n)), 'sha256': hashlib.sha256(open(os.path.join(out, n), 'rb').read()).hexdigest()} for n in ('strofa-ascolto.onnx', 'strofa-testo.onnx', 'strofa-pezzi.txt')]
    if '--scrivi' in sys.argv: open(elenco, 'w').write(json.dumps(r, indent=1) + '\n')
    elif r != json.load(open(elenco)): sys.exit('il modello non corrisponde a programma/strofa-modello.json: ' + json.dumps(r))
    print('modello pronto', r)


main()
