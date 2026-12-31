# Baut die Handy-Seite: python3 bau.py <zielordner>
import sys,base64,os,shutil;from PIL import Image
H=os.path.dirname(os.path.abspath(__file__));S=H+'/../src/';Z=sys.argv[1];os.makedirs(Z,exist_ok=True);r=lambda p:open(p,encoding='utf8').read()
t=r(H+'/src.html').replace('{{HUD}}','data:font/woff2;base64,'+base64.b64encode(open(S+'ui/fonts/oxanium-600.woff2','rb').read()).decode()).replace('{{MQTT}}',r(S+'lib/mqtt.min.js').replace('</script','<\\/script')).replace('{{KERN}}',r(S+'lib/kern.js'))
open(Z+'/index.html','w',encoding='utf8').write(t)
for f in('sw.js','manifest.webmanifest'):shutil.copy(H+'/'+f,Z)
i=Image.open(S+'ui/icon.png').convert('RGBA')
for n in(180,512):
    b=Image.new('RGBA',(n,n),'#03102a');k=int(n*.70);j=i.resize((k,k),Image.LANCZOS);b.alpha_composite(j,((n-k)//2,(n-k)//2));b.convert('RGB').save(f'{Z}/icon-{n}.png',optimize=True)
