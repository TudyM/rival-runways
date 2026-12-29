"""Generates everything in assets/ except assets/photo (scans from ambientCG.com, CC0). Run: python3 tools/make_assets.py   (needs numpy, scipy, numba, pillow)"""
import numpy as np, gzip, sys
from numba import njit
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from PIL import Image
OUT='assets/'; rng=np.random.default_rng(11)
sm=lambda a,b,v:(lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
norm=lambda a:(a-a.min())/(a.max()-a.min())

def spec(n,beta,lo=1,hi=None,aniso=(1,1)):
    """tileable noise with a 1/f^beta spectrum"""
    fy=np.fft.fftfreq(n)[:,None]*n*aniso[1]; fx=np.fft.rfftfreq(n)[None]*n*aniso[0]
    f=np.hypot(fx,fy); f[0,0]=1; a=f**(-beta/2); a[f<lo]=0
    if hi:a[f>hi]=0
    a[0,0]=0; r=np.fft.irfft2(a*np.exp(2j*np.pi*rng.random(a.shape)),s=(n,n)); return r/r.std()
def warp(a,dx,dy):
    n=a.shape[0]; y,x=np.mgrid[:n,:n]; return nd.map_coordinates(a,[(y+dy)%n,(x+dx)%n],order=1,mode='wrap')
def worley(n,k,m=2):
    p=rng.random((k,2)); y,x=np.mgrid[:n,:n]; d,_=cKDTree(p,boxsize=1).query(np.stack([y,x],-1).reshape(-1,2)/n,k=m); return d.reshape(n,n,m)*np.sqrt(k)
def normal(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s
    l=1/np.sqrt(dx*dx+dy*dy+1); return np.stack([-dx*l,-dy*l,l],-1)*.5+.5   # x right, y down the image (= +z in the world)
UNUSED={'rock.jpg','rock_n.jpg','sand.jpg','grass_n.jpg'} # replaced by the photo scans; still computed so that everything after them stays the same
def save(name,a,q=86):
    if name not in UNUSED: Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)).save(OUT+name,quality=q)
def ramp(t,stops):
    xs=[s[0] for s in stops]; return np.stack([np.interp(t,xs,[s[1][c]/255 for s in stops]) for c in range(3)],-1)

# ───────── terrain: 2048² heights over 12.8 km, carved by droplet erosion ─────────
N=2048; SIZE=12800; CELL=SIZE/N; BASEZ=2600; PADY=16
@njit(cache=True)
def erode(h,drops,seed):
    np.random.seed(seed); n=h.shape[0]; sed=np.zeros_like(h); flow=np.zeros_like(h)
    for _ in range(drops):
        x=np.random.random()*(n-3)+1; y=np.random.random()*(n-3)+1
        dx=dy=0.0; v=1.0; w=1.0; s=0.0
        if h[int(y),int(x)]<-6: continue
        for _ in range(150):
            i=int(x); j=int(y); u=x-i; t=y-j
            a=h[j,i]; b=h[j,i+1]; c=h[j+1,i]; d=h[j+1,i+1]
            gx=(b-a)*(1-t)+(d-c)*t; gy=(c-a)*(1-u)+(d-b)*u; h0=a*(1-u)*(1-t)+b*u*(1-t)+c*(1-u)*t+d*u*t
            dx=dx*.12-gx*.88; dy=dy*.12-gy*.88; l=(dx*dx+dy*dy)**.5
            if l<1e-6: break
            dx/=l; dy/=l; nx=x+dx; ny=y+dy
            if nx<1 or ny<1 or nx>=n-2 or ny>=n-2: break
            i2=int(nx); j2=int(ny); u2=nx-i2; t2=ny-j2
            h1=h[j2,i2]*(1-u2)*(1-t2)+h[j2,i2+1]*u2*(1-t2)+h[j2+1,i2]*(1-u2)*t2+h[j2+1,i2+1]*u2*t2
            dh=h1-h0; cap=max(-dh/6.25,.012)*v*w*4.5; flow[j,i]+=w
            if s>cap or dh>0:
                dep=min(dh,s) if dh>0 else (s-cap)*.28
                s-=dep; h[j,i]+=dep*(1-u)*(1-t); h[j,i+1]+=dep*u*(1-t); h[j+1,i]+=dep*(1-u)*t; h[j+1,i+1]+=dep*u*t; sed[j,i]+=dep
            else:
                er=min((cap-s)*.28,-dh)
                for jj in range(-2,3):
                    for ii in range(-2,3):
                        k=max(0.,2.6-(ii*ii+jj*jj)**.5)/22.9
                        if 0<=j+jj<n and 0<=i+ii<n: h[j+jj,i+ii]-=er*k
                s+=er
            v=min((max(v*v-dh*.35,0.0))**.5,6.0); w*=.991; x=nx; y=ny
            if h1<-14: break
    return sed,flow
@njit(cache=True)
def thermal(h,it,talus):   # loose rock slides until slopes rest
    n=h.shape[0]
    for _ in range(it):
        for j in range(1,n-1):
            for i in range(1,n-1):
                if h[j,i]<2: continue
                bi=0;bj=0;bd=0.
                for dj in(-1,0,1):
                    for di in(-1,0,1):
                        if di==0 and dj==0: continue
                        d=(h[j,i]-h[j+dj,i+di])/((di*di+dj*dj)**.5)
                        if d>bd: bd=d;bi=di;bj=dj
                if bd>talus: m=(bd-talus)*.4; h[j,i]-=m; h[j+bj,i+bi]+=m
def terrain():
    y,x=np.mgrid[:N,:N]; X=(x/(N-1)-.5)*SIZE; Z=(y/(N-1)-.5)*SIZE
    f=lambda b,lo,hi=None:spec(N,b,lo,hi)
    A=f(3.2,3); B=f(2.6,8); C=f(2.2,20); wx=f(3,3)*170; wz=f(3,3)*170; Xw=X+wx; Zw=Z+wz
    ridge=1-np.abs(spec(N,2.9,4))*.95; ridge2=1-np.abs(spec(N,2.5,9))*.9
    h=np.full((N,N),-70.)
    def isle(cx,cz,rx,rz,top,rug):
        nonlocal h
        d=np.hypot((Xw-cx)/rx,(Zw-cz)/rz); m=sm(1.15,.1,d); hh=-70+sm(1.35,.82,d)*78+m**1.35*top*(.5+rug*(.5*ridge+.2*ridge2)+.1*A); h=np.maximum(h,hh)
    isle(-1750,-150,1650,1250,560,1.0); isle(1800,250,1650,1250,620,1.0)     # two mountain islands with a strait between
    isle(-3900,2300,900,800,260,.8); isle(3900,-2300,950,850,300,.8); isle(3700,2700,700,600,170,.7); isle(-3800,-2700,750,650,190,.7)
    isle(-5000,300,600,900,240,.8); isle(5100,-100,600,800,220,.8); isle(150,5000,900,500,130,.6); isle(-200,-5000,950,500,140,.6)
    for s in(1,-1):   # airfield islands: low, rolling, hills to the sides
        isle(0,s*BASEZ,1250,1050,34,.25); isle(-900*s,s*(BASEZ+250),520,620,150,.7); isle(980*s,s*(BASEZ-60),420,560,120,.7)
    h+=B*5*sm(-20,40,h)+C*2.2*sm(-10,60,h)
    strait=np.exp(-((X-160*np.sin(Z/500))/330)**2)*sm(2100,1300,np.abs(Z)); h-=strait*np.maximum(h+34,0)*.94
    h=h.astype(np.float64); thermal(h,40,8.8); sed,flow=erode(h,2600000,3); thermal(h,40,7.8); s2,f2=erode(h,1100000,8); flow+=f2; thermal(h,16,8.3)
    h=nd.gaussian_filter(h,.7)
    for s in(1,-1):   # level the airfields and keep the approaches low
        px=np.maximum(0,np.abs(X)-230); pz=np.maximum(0,np.abs(Z-s*BASEZ)-520); d=np.hypot(px,pz); k=sm(330,0,d); h=h*(1-k)+PADY*k; h[d<12]=PADY
        app=sm(420,200,np.abs(X))*sm(500,700,np.abs(Z-s*BASEZ))*sm(1700,1200,s*Z-BASEZ)*(s*Z>0); h=np.where((app>0)&(h>PADY-3),h*(1-app)+np.minimum(h,PADY-3)*app,h)
    edge=sm(5900,6350,np.maximum(np.abs(X),np.abs(Z))); h=h*(1-edge)-70*edge
    gy,gx=np.gradient(h,CELL); slope=np.hypot(gx,gy)
    ao=np.zeros_like(h)
    for r in(3,8,20,50): ao+=np.clip((nd.gaussian_filter(h,r)-h)/(r*CELL*.55),-1,1)
    ao=np.clip(1-np.maximum(ao,0)*.42,.3,1)
    fl=np.clip(np.log1p(nd.gaussian_filter(flow,1.1))/5.4,0,1)
    fn=norm(spec(N,2.4,6)); forest=sm(.36,.5,fn+.12*fl)*sm(9,20,h)*sm(430,300,h+C*18)*sm(.72,.46,slope)
    for s in(1,-1): forest*=1-sm(420,300,np.hypot(np.maximum(0,np.abs(X)-230),np.maximum(0,np.abs(Z-s*BASEZ)-520)))*1.0
    for s in(1,-1): forest*=1-((np.abs(X)<330)&(np.abs(Z-s*BASEZ)<1500))
    H=np.clip((h+80)/800*65535,0,65535).astype(np.uint16); d=np.diff(H.astype(np.int32),axis=1,prepend=0).astype(np.uint16)
    open(OUT+'height.bin.gz','wb').write(gzip.compress((d&255).astype(np.uint8).tobytes()+(d>>8).astype(np.uint8).tobytes(),9))
    save('land.png',np.stack([forest,fl,ao],-1)[::2,::2]); print('height',h.min(),h.max(),'land',(h>0).mean())
    return h

# ───────── ground detail, 1024² tiles ─────────
def ground():
    n=1024
    # grass: clumps of blades, dry patches
    b=sum(spec(n,.9,90,None,a) for a in((1,.35),(.35,1),(.7,.7)))/1.8; cl=spec(n,2.2,6,90); dry=norm(spec(n,2.6,3,40)); gh=b*.55+cl*.8
    t=np.clip(.5+gh*.15,0,1); g=ramp(t,[(0,(38,50,18)),(.35,(76,94,36)),(.65,(110,126,54)),(1,(160,162,92))]); d=sm(.5,.8,dry)[...,None]*.55
    save('grass.jpg',g*(1-d)+ramp(t,[(0,(54,44,24)),(.5,(124,106,64)),(1,(182,164,112))])*d); 
    # rock: warped strata, fractures, lichen
    s=spec(n,2.1,3); wx,wy=spec(n,2.6,2)*26,spec(n,2.6,2)*26; w=worley(n,70); cr=warp(w[...,1]-w[...,0],wx,wy); w2=worley(n,900); cr2=warp(w2[...,1]-w2[...,0],wx*.4,wy*.4)
    st=warp(spec(n,1.9,5,None,(.25,1.6)),wx*.6,wy*.6); rh=s*.5+st*.5+sm(0,.22,cr)*1.1+sm(0,.25,cr2)*.45+spec(n,1.2,60)*.22; rh=(rh-rh.mean())/rh.std()
    t=np.clip(.5+rh*.19,0,1); r=ramp(t,[(0,(34,31,29)),(.3,(84,77,70)),(.6,(128,118,106)),(1,(188,178,163))]); l=sm(.62,.82,norm(spec(n,1.9,8)))[...,None]*.35
    save('rock.jpg',r*(1-l)+np.array([104,104,72])/255*l*(.6+t[...,None]*.7))
    # sand: ripples and pebbles
    sh=warp(np.sin(np.mgrid[:n,:n][0]*2*np.pi*34/n),spec(n,3,2)*9,spec(n,3,2)*9)*.5+spec(n,1.4,30)*.6+spec(n,2.4,3)*.5
    t=np.clip(.5+sh*.16,0,1); save('sand.jpg',ramp(t,[(0,(139,117,84)),(.5,(191,168,126)),(1,(226,209,170))]))
    # normals: grass+sand share one softness, rock its own
    save('grass_n.jpg',normal(gh,.55),90); save('rock_n.jpg',normal(nd.gaussian_filter(rh,.8,mode='wrap'),1.5),90)
    # asphalt / concrete grey, multiplied in the runway and apron materials
    a=spec(n,.6,120)*.5+spec(n,2.3,2)*.5; cw=worley(n,22); ck=warp(cw[...,1]-cw[...,0],spec(n,2,4)*9,spec(n,2,4)*9); a=np.clip(.62+a*.085,0,1)*(1-.42*sm(.022,.004,ck))
    save('asphalt.jpg',np.repeat(a[...,None],3,-1))

# ───────── sea: a wind-driven wave spectrum ─────────
def sea():
    n=512; k=np.fft.fftfreq(n)*n; kx,ky=np.meshgrid(k,k); K=np.hypot(kx,ky); K[0,0]=1; c=(kx*.8+ky*.6)/K
    P=np.exp(-(5/K)**2)/K**3.4*(.25+c*c); P[K>150]=0; P[0,0]=0
    h=np.fft.ifft2(np.sqrt(P)*(rng.normal(size=(n,n))+1j*rng.normal(size=(n,n)))).real; h/=h.std(); save('waves.jpg',normal(h+.18*np.abs(h),2.6),92)
    f=norm(spec(n,1.7,4)); w=worley(n,260); save('foam.jpg',np.repeat((sm(.3,.02,w[...,1]-w[...,0])*sm(.35,.75,f))[...,None],3,-1),85)

# ───────── sprites ─────────
def puffs(name,n,cells,soft,detail,cloud):
    im=np.zeros((n*cells,n*cells,4)); y,x=np.mgrid[:n,:n]; X=x/(n-1)*2-1; Y=y/(n-1)*2-1; R=np.hypot(X,Y)
    for c in range(cells*cells):
        d=np.zeros((n,n)); L=np.zeros((n,n))
        for _ in range(26 if cloud else 15):
            a=rng.random()*6.283; q=rng.random()**.6*(.5 if cloud else .42); px,py=np.cos(a)*q,np.sin(a)*q*(.75 if cloud else 1); r=rng.uniform(.26,.5)
            e=np.hypot(X-px,Y-py)/r; b=np.clip(1-e*e,0,1); z=np.sqrt(b); hgt=z*r+rng.uniform(-.1,.1); m=(hgt>L)&(b>0); d+=b**1.2; L=np.where(m,hgt,L)
        f=spec(n,2.0,3); f2=spec(n,1.7,9); a=np.clip(d*soft*(.75+detail*f*.5+detail*f2*.25)-.12,0,1)*sm(.98,.55,R)
        hh=nd.gaussian_filter(L*(.6 if cloud else 1)+f*.018+f2*.003,9 if cloud else 3.2); gy,gx=np.gradient(hh,2/n); nl=1/np.sqrt(gx*gx+gy*gy+1)
        im[(c//cells)*n:(c//cells+1)*n,(c%cells)*n:(c%cells+1)*n]=np.stack([-gx*nl*.5+.5,gy*nl*.5+.5,np.clip(.55+f*.1+f2*.08+.35*a,0,1),a],-1)   # normal xy, density, alpha
    Image.fromarray((np.clip(im,0,1)*255).astype(np.uint8)).save(OUT+name,quality=84,method=6)
def trees():
    """four trees splatted leaf by leaf in 3D, so every pixel has a colour, a depth and a normal"""
    w,h=384,768; A=np.zeros((h,w*4,4)); Nn=np.zeros((h,w*4,3)); r=np.random.default_rng(8)
    for t in range(4):
        col=np.zeros((h,w,3)); nor=np.zeros((h,w,3)); z=np.full((h,w),-9.); a=np.zeros((h,w)); P=[]
        if t<2:
            for tier in range(26):
                v=(tier+.25)/26; y=.012+v*.86; R=.006+.44*v**.92*(1 if t else .82)*r.uniform(.86,1.08); k=int(5+v*9)
                for b in range(k):
                    an=b/k*6.283+tier*1.9+r.uniform(-.15,.15); L=R*r.uniform(.66,1.1); n=int(26+420*L)
                    q=r.random(n)**.8; sp=((1-q)*.030+.007)*(.22+.85*v); x=np.cos(an)*q*L+r.normal(0,1,n)*sp; zz=np.sin(an)*q*L+r.normal(0,1,n)*sp; yy=y+q*L*.17*(1+.8*v)+np.abs(r.normal(0,1,n))*.009
                    P.append(np.stack([x,yy,zz,np.full(n,an),.30+.70*q],-1))
            P=np.concatenate(P); base=np.array([.115,.185,.095]) if t else np.array([.10,.165,.10]); sz=(1.2,2.6); cx,cy,cz=0,None,0
        else:
            blobs=[(r.uniform(-.27,.27),r.uniform(.46,.76),r.uniform(-.25,.25),r.uniform(.10,.2)) for _ in range(22)]
            for bx,by,bz,br in blobs:
                n=int(8000*br); d=r.normal(0,1,(n,3)); d/=np.linalg.norm(d,axis=1)[:,None]; q=r.random(n)**.33*br
                P.append(np.stack([bx+d[:,0]*q,by+d[:,1]*q*.52,bz+d[:,2]*q,np.zeros(n),.35+.65*(q/br)**2*np.clip(.6-d[:,1]*.5,.2,1)],-1))
            P=np.concatenate(P); base=np.array([.17,.23,.085]) if t==2 else np.array([.205,.235,.11]); sz=(2,4.2)
        def put(x,y,zz,c,n,rad):
            X=(x*.96+.5)*w; Y=y*(h-6)+2
            for k in range(len(X)):
                R=rad[k]; x0,x1,y0,y1=int(X[k]-R),int(X[k]+R)+2,int(Y[k]-R),int(Y[k]+R)+2
                if x0<0 or y0<0 or x1>w or y1>h: continue
                gy,gx=np.mgrid[y0:y1,x0:x1]; m=((gx-X[k])**2+(gy-Y[k])**2<R*R)&(zz[k]>z[y0:y1,x0:x1])
                z[y0:y1,x0:x1][m]=zz[k]; col[y0:y1,x0:x1][m]=c[k]; nor[y0:y1,x0:x1][m]=n[k]; a[y0:y1,x0:x1][m]=1
        ty=np.linspace(.80 if t<2 else .62,.995,500); tr=.016+.012*(ty>.9); 
        for off in np.linspace(-1,1,9): put(off*tr,ty,np.full(500,-.02 if t<2 else -.12)+np.sqrt(1-off*off)*tr,np.tile(np.array([.16,.12,.085])*(.7+.3*np.sqrt(1-off*off)),(500,1)),np.tile([off,0,np.sqrt(1-off*off)],(500,1)),np.full(500,2.5))
        n=np.stack([P[:,0],np.where(True,(.5-P[:,1])*.4+.2 if t<2 else (.62-P[:,1])*2.2+.1,0),P[:,2]+.12],-1)+r.normal(0,.12,(len(P),3)); n/=np.linalg.norm(n,axis=1)[:,None]
        c=base*P[:,4:5]*r.uniform(.62,1.3,(len(P),1))*np.stack([r.uniform(.9,1.15,len(P)),np.ones(len(P)),r.uniform(.8,1.1,len(P))],-1)
        put(P[:,0],P[:,1],P[:,2],c,n,r.uniform(*sz,len(P)))
        i=nd.distance_transform_edt(a==0,return_distances=False,return_indices=True); A[:,t*w:(t+1)*w,:3]=col[i[0],i[1]]; A[:,t*w:(t+1)*w,3]=a; Nn[:,t*w:(t+1)*w]=nor[i[0],i[1]]*.5+.5
    A[...,:3]=np.clip(A[...,:3],0,1)**(1/2.2); Image.fromarray((A*255).astype(np.uint8)).save(OUT+'trees.webp',quality=90,method=6); save('trees_n.jpg',Nn,88)

def volume():
    """64³ tileable noise for the clouds: billows in the first channel, fine wisps in the second"""
    n=64; g=np.stack(np.meshgrid(*[np.arange(n)/n]*3,indexing='ij'),-1).reshape(-1,3)
    def wor(k): return 1-np.clip(cKDTree(rng.random((k**3,3)),boxsize=1).query(g)[0].reshape(n,n,n)*k*.95,0,1)
    def per(beta,lo):
        f=np.fft.fftfreq(n)*n; K=np.sqrt(sum(q**2 for q in np.meshgrid(f,f,f,indexing='ij'))); K[0,0,0]=1; a=K**(-beta/2); a[K<lo]=0; a[0,0,0]=0; x=np.fft.ifftn(a*np.exp(2j*np.pi*rng.random((n,n,n)))).real; return x/x.std()
    w=wor(4)*.6+wor(8)*.28+wor(15)*.12; a=norm(per(3.4,2)*.16+w); b=norm(wor(6)*.5+wor(12)*.32+wor(22)*.18+per(3,4)*.03)
    a=np.clip((a-np.percentile(a,1))/(np.percentile(a,99)-np.percentile(a,1)),0,1); b=np.clip((b-np.percentile(b,1))/(np.percentile(b,99)-np.percentile(b,1)),0,1)
    open(OUT+'noise3d.bin','wb').write((np.stack([a,b],-1)*255).astype(np.uint8).tobytes())

if __name__=='__main__':
    want=sys.argv[1:] or ['terrain','ground','sea','sprites','trees','volume']
    if 'terrain' in want: terrain()
    if 'ground' in want: ground()
    if 'sea' in want: sea()
    if 'sprites' in want: puffs('smoke.webp',256,2,.9,.9,False); puffs('cloud.webp',384,2,.55,.45,True)
    if 'trees' in want: trees()
    if 'volume' in want: volume()
