# Ricevitore NDI per le prove: segue in parallelo le due sorgenti di Proietta e descrive cosa arriva.
import time, os, json, numpy as np
from cyndilib.finder import Finder
from cyndilib.receiver import Receiver, ReceiveFrameType
from cyndilib.video_frame import VideoRecvFrame
from cyndilib.audio_frame import AudioRecvFrame
from cyndilib.wrapper.ndi_recv import RecvColorFormat, RecvBandwidth
fase=lambda: open('/tmp/ndi_fase').read().strip() if os.path.exists('/tmp/ndi_fase') else ''
f=Finder(); f.open(); t=time.time(); found={}
while time.time()-t<60 and len(found)<2:
    f.wait_for_sources(1)
    for n in f.get_source_names():
        if 'Prova - Schermo' in n: found['schermo']=f.get_source(n)
        if 'Prova - Testo' in n: found['testo']=f.get_source(n)
print('trovate', {k:v.name for k,v in found.items()}, flush=True)
rx={}
for k,src in found.items():
    r=Receiver(color_format=RecvColorFormat.BGRX_BGRA, bandwidth=RecvBandwidth.highest); vf=VideoRecvFrame(); af=AudioRecvFrame(); r.set_video_frame(vf); r.set_audio_frame(af); r.connect_to(src)
    rx[k]=dict(r=r,vf=vf,af=af)
def grab(x):
    vf=x['vf']; a=np.zeros(vf.get_data_size(),dtype=np.uint8); vf.fill_p_data(a); st=vf.get_line_stride(); return a.reshape(vf.yres,st//4,4)[:,:vf.xres].copy()
def misura(sec, tag):
    st={k:dict(fotogrammi=0,campioni_audio=0,picco=[0,0],best=None,score=-1) for k in rx}
    t=time.time()
    while time.time()-t<sec:
        for k,x in rx.items():
            rt=x['r'].receive(ReceiveFrameType.recv_all, 5); s=st[k]
            if rt & ReceiveFrameType.recv_video:
                s['fotogrammi']+=1
                if s['fotogrammi']%3==1:
                    fr=grab(x); sc=int((fr[:,:,3]>0).sum()) if k=='testo' else int(fr[:,:,:3].sum()//1000)
                    if sc>s['score']: s['score']=sc; s['best']=fr
            if rt & ReceiveFrameType.recv_audio and x['af'].read_length:
                d,ts=x['af'].get_read_data(); s['campioni_audio']+=d.shape[1]; s['picco']=[max(s['picco'][0],round(float(np.abs(d[0]).max()),3)),max(s['picco'][1],round(float(np.abs(d[1]).max()),3))]
    out={}
    for k,s in st.items():
        fr=s.pop('best'); s.pop('score')
        if fr is not None:
            al=fr[:,:,3]
            s.update(dim=f'{fr.shape[1]}x{fr.shape[0]}', alfa={'trasparente':round(float((al==0).mean()),3),'pieno':round(float((al==255).mean()),3),'intermedio':round(float(((al>0)&(al<255)).mean()),3)})
            np.save(f'/tmp/ndi_{tag}_{k}.npy', fr)
        out[k]=s
    print(tag, json.dumps(out), flush=True)
done=set(); t=time.time()
while time.time()-t<100:
    ph=fase()
    if ph in ('testo','video') and ph not in done:
        time.sleep(1.5); misura(5, ph); done.add(ph)
    if ph=='fine': break
    time.sleep(0.2)
