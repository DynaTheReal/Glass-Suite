# Bilder für das Setup-Fenster im Stil der Website
from playwright.sync_api import sync_playwright
from PIL import Image
import base64
S='/home/claude/dt/app/show/';u=lambda f,t:f'data:{t};base64,'+base64.b64encode(open(S+f,'rb').read()).decode()
T=[('rewind',9,-7),('glassdrop',31,6),('glasslink',54,-5),('jarvis',77,0)]
css=f"<style>@font-face{{font-family:A;src:url({u('Anybody.woff2','font/woff2')});font-weight:100 900}}@font-face{{font-family:H;src:url({u('Hanken.woff2','font/woff2')});font-weight:100 900}}*{{margin:0;box-sizing:border-box}}body{{width:760px;height:470px;background:#000;color:#fff;font-family:H;position:relative;overflow:hidden}}.g{{position:absolute;border-radius:50%;filter:blur(46px)}}h1{{font:900 112px/1 A;letter-spacing:-.022em;position:absolute;left:46px;top:196px;white-space:nowrap}}</style>"
bg="".join(f"<div class=g style='left:{x}px;top:10px;width:230px;height:230px;background:{c}'></div>" for x,c in[(0,'rgba(30,110,255,.42)'),(170,'rgba(120,150,200,.16)'),(350,'rgba(150,140,110,.22)'),(520,'rgba(20,130,235,.36)')])
ti="".join(f"<img src='{u(n+'.webp','image/webp')}' style='position:absolute;left:{x}%;top:{62 if i%2==0 else 84}px;width:94px;transform:rotate({r}deg)'>" for i,(n,x,r) in enumerate(T))
W="<h1>DynaTools</h1>"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);g=b.new_page(viewport={'width':760,'height':470})
    def sh(h,f,clip=None):
        g.set_content(css+h);g.wait_for_timeout(500);g.screenshot(path='/tmp/_x.png',**({'clip':clip} if clip else {}));Image.open('/tmp/_x.png').convert('RGB').save(f'/home/claude/dt/build/{f}.bmp');Image.open('/tmp/_x.png').save(f'/home/claude/dt/build/{f}.png')
    sub="<p style='position:absolute;left:52px;top:344px;width:330px;font:600 17px/1.45 H;color:#d5dae4'>Vier Apps, ein Setup. Beim Installieren zeigen sie dir, was sie können.</p>"
    btn="<div style='position:absolute;left:456px;top:350px;width:252px;height:58px;border-radius:17px;background:#2f7bff;border:1px solid rgba(255,255,255,.5);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -5px 0 rgba(0,0,40,.22);font:750 19px/54px H;text-align:center'>Installieren</div>"
    sh(bg+ti+W+sub,'DynaTools-a');sh(bg+ti+W+sub+btn,'DynaTools-k',{'x':456,'y':350,'width':252,'height':58});sh(bg+ti+W+"<p style='position:absolute;left:52px;top:344px;font:600 17px H;color:#d5dae4'>Gleich geht es los</p>",'DynaTools-b');b.close()
