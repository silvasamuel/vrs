/*
 * Paredes em WebGL da VRS Soluções e Pintura.
 *
 * Parede.mural(canvas): parede crua com fita crepe, que o rolo pinta e a fita revela.
 * Parede.luz(canvas):   parede no escuro, para o teste da luz rasante.
 *
 * As duas devolvem null quando o aparelho não tem WebGL. A página funciona sem elas.
 */
(function () {
  'use strict';

  const VERTICE = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

  const RUIDO = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  float acaso(vec2 p){
    vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z);
  }
  vec2 acaso2(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33);
    return fract((q.xx+q.yz)*q.zy)*2.-1.;
  }
  float vn(vec2 p){
    vec2 i=floor(p), f=fract(p), w=f*f*f*(f*(f*6.-15.)+10.);
    float a=dot(acaso2(i),f), b=dot(acaso2(i+vec2(1.,0.)),f-vec2(1.,0.));
    float c=dot(acaso2(i+vec2(0.,1.)),f-vec2(0.,1.)), d=dot(acaso2(i+vec2(1.,1.)),f-vec2(1.,1.));
    return clamp(mix(mix(a,b,w.x),mix(c,d,w.x),w.y)*.78+.5,0.,1.);
  }
  float fbm(vec2 p){
    float s=0., a=.5;
    for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; }
    return s;
  }`;

  /* Reboco: relevo e manchas calculados uma vez só e guardados em textura. */
  const REBOCO = RUIDO + `
  uniform float uEsc;
  float altura(vec2 p){
    float h=1.15*fbm(p*.0040);
    vec2 q=p+95.*vec2(vn(p*.0042),vn(p*.0042+31.));
    h+=.20*vn(vec2(q.x*.010+q.y*.003,q.y*.062-q.x*.016));
    vec2 g=mat2(.8,.6,-.6,.8)*p;
    h+=.050*vn(g*.19)+.070*vn(g*.47)+.060*vn(g*1.05);
    h-=.050*smoothstep(.72,.82,vn(g*.085+3.));
    float fio=abs(vn(p*.0036+vec2(4.4,17.))-.5+.020*(vn(p*.05)-.5)+.008*(vn(p*.21)-.5));
    float trinca=(1.-smoothstep(.0,.0024,fio))*smoothstep(.50,.62,vn(p*.0021+8.));
    return h-.30*trinca;
  }
  void main(){
    vec2 p=gl_FragCoord.xy*uEsc; float e=1.1;
    float hx=altura(p+vec2(e,0.))-altura(p-vec2(e,0.));
    float hy=altura(p+vec2(0.,e))-altura(p-vec2(0.,e));
    vec3 n=normalize(vec3(-hx,-hy,.24));
    gl_FragColor=vec4(n.xy*.5+.5,altura(p)*.6,fbm(p*.0021+5.));
  }`;

  const MURAL = RUIDO + `
  uniform vec2 uRes; uniform float uDpr;
  uniform sampler2D uReboco, uMao;
  uniform vec3 uTinta, uFitaCor;
  uniform float uFaixas, uCaminho, uSol, uPlano, uMeia;
  uniform float uPasso[8];
  uniform vec4 uFita[12];
  uniform float uSolta[12];
  uniform vec2 uRolo;

  float quadro(vec2 q,vec2 a,vec2 b,float s){
    vec2 e=smoothstep(a-s,a+s,q)*(1.-smoothstep(b-s,b+s,q)); return e.x*e.y;
  }
  float janela(vec2 p,vec2 T){
    vec2 q=p-vec2(T.x*(.60+.22*uSol),-T.y*.06); q.x+=q.y*.52; q/=max(T.x,T.y)*.34;
    float s=.012+.05*clamp(q.y,0.,2.);
    return quadro(q,vec2(0.),vec2(.46,.70),s)+quadro(q,vec2(.50,0.),vec2(.96,.70),s)
          +quadro(q,vec2(0.,.75),vec2(.46,1.45),s)+quadro(q,vec2(.50,.75),vec2(.96,1.45),s);
  }

  void main(){
    vec2 g=gl_FragCoord.xy, uv=g/uRes, T=uRes/uDpr;
    vec2 p=vec2(g.x,uRes.y-g.y)/uDpr;
    vec4 r=texture2D(uReboco,uv);
    vec2 rel=r.rg*2.-1.;

    /* tinta: faixas do rolo, alternando subida e descida */
    float m=70., fw=T.x/uFaixas;
    float fi=clamp(floor((p.x+5.*(vn(vec2(p.y*.018,3.))-.5))/fw),0.,uFaixas-1.);
    float passo=0.;
    for(int i=0;i<8;i++){ if(abs(float(i)-fi)<.5) passo=uPasso[i]; }
    float s=mod(fi,2.)<.5?T.y-p.y:p.y;
    float frente=passo*(T.y+2.*m)-m;
    float barba=11.*(vn(vec2(p.x*.05,fi*7.))-.5)+9.*(vn(vec2(p.x*.28,s*.05))-.5);
    float tinta=smoothstep(0.,1.5,frente-s+barba)*step(.0001,passo);
    float molhado=exp(-max(uCaminho-(fi*(T.y+2.*m)+s+m),0.)/(T.y*.55))*tinta;

    float mao=texture2D(uMao,uv).r;
    mao=smoothstep(.42,.58,mao+.34*(vn(p*.16)-.5));
    molhado=max(molhado,mao*(1.-tinta)*exp(-length(p-uRolo)/190.));
    tinta=max(tinta,mao);

    /* fita crepe */
    float dentro=0., presa=0., fundo=-99.;
    vec2 relFita=vec2(0.); float rugaTom=0.;
    vec3 soltaCor=vec3(0.); float soltaA=0., sombra=0.;
    for(int k=0;k<12;k++){
      vec2 A=uFita[k].xy, d=uFita[k].zw-A; float L=length(d); d/=L; vec2 n=vec2(-d.y,d.x);
      float fk=float(k), u=dot(p-A,d), v=dot(p-A,n), av=abs(v), sol=uSolta[k];
      /* longe da fita não há o que calcular */
      bool parada=sol<=0.||sol>=1.;
      if(av>(parada?uMeia+1.:L*.36+uMeia*2.+32.)||(parada&&(u<-uMeia-12.||u>L+uMeia+12.))) continue;
      float rasgo=4.*abs(fract(v*.13+fk*.37)-.5)+5.*vn(vec2(v*.30,fk*9.));
      float ini=-uMeia-rasgo+4., fim=L+uMeia+rasgo-4.;
      float lado=1.-smoothstep(uMeia-.6,uMeia+.6,av);
      float cabe=lado*smoothstep(ini-.6,ini+.6,u)*(1.-smoothstep(fim-.6,fim+.6,u));
      dentro=max(dentro,cabe);
      fundo=max(fundo,min(uMeia-av,min(u-ini,fim-u)));

      float f=mix(ini-14.,fim+14.,min(sol/.78,1.));
      float presaK=cabe*smoothstep(f-.7,f+.7,u);
      if(presaK>.01){
        presa=max(presa,presaK);
        float ruga=vn(vec2(u*.62,v*.05+fk*5.));
        vec2 b=n*sign(v)*smoothstep(uMeia-2.6,uMeia,av)*.9+d*(ruga-.5)*.30;
        relFita=vec2(b.x,-b.y); rugaTom=ruga;
      }
      if(sol>0.&&sol<1.){
        float voo=pow(max(sol-.70,0.)/.30,2.)*(L+uMeia*4.);
        float comp=min(f-ini,L*.92+uMeia);
        float larg=uMeia*(1.+.26*clamp((u-f)/L,0.,1.));
        float giro=(mod(fk,2.)<.5?1.:-1.)*.30;
        float uu=u-f-voo, vv=v-giro*uu*uu/L;
        float some=1.-smoothstep(.86,1.,sol);
        float a=smoothstep(-.7,.7,uu)*(1.-smoothstep(comp-.7,comp+.7,uu+rasgo))*(1.-smoothstep(larg-.7,larg+.7,abs(vv)))*some;
        float rolo=clamp(uu/26.,0.,1.);
        float luz=mix(.70,1.10,sin(rolo*1.5708))*(1.-.10*rolo);
        vec3 c=mix(uFitaCor,vec3(1.),.42)*luz*(.95+.10*vn(vec2(uu*.6,vv*.06)));
        soltaCor=c*a+soltaCor*(1.-a); soltaA=a+soltaA*(1.-a);
        vec2 ps=p-vec2(9.,17.); float us=dot(ps-A,d)-f-voo, vs=dot(ps-A,n)-giro*us*us/L;
        sombra=max(sombra,smoothstep(-10.,16.,us)*(1.-smoothstep(comp-14.,comp+10.,us))*(1.-smoothstep(larg-9.,larg+9.,abs(vs)))*some);
      }
    }

    vec3 luzDir=normalize(vec3(-.48,.60,.64));
    float sol=janela(p,T);

    /* parede crua */
    vec3 nR=normalize(vec3(rel,sqrt(max(.05,1.-dot(rel,rel)))));
    float dR=dot(nR,luzDir);
    vec3 cor=mix(vec3(.770,.785,.775),vec3(.900,.905,.890),smoothstep(.36,.64,r.a));
    cor*=.56+.68*dR;

    /* massa branca embaixo da fita: é ela que aparece quando a fita sai */
    float dP=dot(normalize(vec3(rel*.22,1.)),luzDir);
    vec3 massa=vec3(.975,.980,.965)*(.70+.46*dP);
    massa*=1.-.16*(1.-smoothstep(0.,3.2,fundo))*tinta;
    cor=mix(cor,massa,dentro);

    /* filme de tinta */
    vec2 casca=(vec2(vn(p*.52),vn(p*.52+40.))-.5)*.30+(vec2(vn(p*1.1),vn(p*1.1+9.))-.5)*.16;
    vec2 relT=rel*.24+casca+(presa>.5?relFita:vec2(0.));
    vec3 nT=normalize(vec3(relT,1.));
    float dT=dot(nT,luzDir);
    vec3 filme=uTinta*(.70+.52*dT);
    filme*=1.-.09*molhado;
    float brilho=pow(max(dot(nT,normalize(luzDir+vec3(0.,0.,1.))),0.),42.);
    filme+=brilho*molhado*.34;

    /* fita à vista ou fita já coberta de tinta */
    vec3 nF=normalize(vec3(rel*.10+relFita,1.));
    vec3 fita=uFitaCor*(.56+.70*dot(nF,luzDir))*(.95+.10*rugaTom);
    cor=mix(cor,fita,presa);
    cor=mix(cor,filme,tinta*(1.-dentro*(1.-presa)));

    /* sol entrando pela janela da obra */
    cor*=mix(vec3(.925,.945,.975),vec3(1.085,1.065,1.015),sol);
    cor*=1.-.10*smoothstep(.35,1.05,length((uv-vec2(.42,.62))*vec2(1.,.85)));

    /* no fim a parede vira cor chapada e emenda com a próxima seção */
    float chapa=uPlano*smoothstep(.0,.75,1.-uv.y);
    cor=mix(cor,mix(uTinta,vec3(.969,.973,.961),dentro*(1.-presa)),chapa);

    cor=mix(cor,cor*.66,sombra*(1.-soltaA));
    cor=cor*(1.-soltaA)+soltaCor;
    cor+=(acaso(g)-.5)/200.;
    gl_FragColor=vec4(cor,1.);
  }`;

  /*
   * Luz rasante. O lado esquerdo tem os defeitos que o preparo resolve:
   * emenda de placa, parafuso marcado, onda de massa e marca de rolo.
   */
  const RELEVO = RUIDO + `
  uniform vec2 uTam; uniform float uEsc, uCorte;
  float ruim(vec2 p){
    float h=1.5*fbm(p*.0075)+.55*vn(p*.021+4.);
    float junta=abs(p.x-uTam.x*uCorte*.60);
    h+=.85*exp(-pow(junta/17.,2.))-.42*exp(-pow(junta/3.,2.));
    vec2 q=vec2(p.x-uTam.x*uCorte*.60-46.,mod(p.y+40.,118.)-59.);
    float d=length(q); h+=.62*exp(-pow(d/9.,2.))-.75*exp(-pow(d/3.6,2.));
    float faixa=mod(p.x+8.*vn(vec2(p.y*.02,1.)),74.);
    h+=.17*exp(-pow((faixa-37.)/2.6,2.))*smoothstep(.35,.6,vn(p*.006+22.));
    vec2 e=(p-uTam*vec2(uCorte*.27,.36))/vec2(120.,84.); float re=length(e)+.18*(vn(p*.03)-.5);
    h+=.75*(1.-smoothstep(.86,1.,re));
    h+=.05*vn(p*.42)+.035*vn(p*.95);
    return h;
  }
  float boa(vec2 p){ return .05*fbm(p*.006)+.020*vn(p*.42)+.016*vn(p*.95); }
  float altura(vec2 p,bool pronta){ return pronta?boa(p):ruim(p); }
  void main(){
    vec2 p=gl_FragCoord.xy*uEsc; float e=1.2; bool k=p.x>uTam.x*uCorte;
    float hx=altura(p+vec2(e,0.),k)-altura(p-vec2(e,0.),k);
    float hy=altura(p+vec2(0.,e),k)-altura(p-vec2(0.,e),k);
    gl_FragColor=vec4(clamp(vec2(hx,hy)*2.2,-1.,1.)*.5+.5,altura(p,k)*.25,1.);
  }`;

  const LUZ = RUIDO + `
  uniform vec2 uRes; uniform float uDpr, uCorte, uForca; uniform vec2 uLamp;
  uniform sampler2D uRelevo;
  void main(){
    vec2 g=gl_FragCoord.xy, uv=g/uRes, T=uRes/uDpr, p=g/uDpr;
    vec4 r=texture2D(uRelevo,uv);
    vec2 inc=(r.rg*2.-1.)/2.2/2.4;
    vec3 n=normalize(vec3(-inc*13.,1.));
    vec2 lamp=vec2(uLamp.x,T.y-uLamp.y);
    vec2 v=lamp-p; float d=length(v);
    vec3 l=normalize(vec3(v,26.+d*.10));
    float dif=max(dot(n,l),0.);

    /* sombra projetada: anda em direção à lâmpada procurando relevo mais alto */
    float h0=r.b*4., som=1.; vec2 dir=v/max(d,1.);
    for(int i=1;i<=9;i++){
      float a=float(i)*float(i)*.95+1.; float xa=p.x+dir.x*a-T.x*uCorte;
      if(a>d||xa*(p.x-T.x*uCorte)<0.||abs(xa)<2.) break;
      float hs=texture2D(uRelevo,(p+dir*a)*uDpr/uRes).b*4.;
      som=min(som,1.-smoothstep(.0,.30,hs-h0-a*.030));
    }
    float cai=1./(1.+pow(d/(150.+T.x*.10),2.));
    vec3 base=vec3(.93,.92,.89);
    vec3 cor=base*vec3(1.,.90,.74)*(dif*1.7+.10)*cai*mix(.34,1.,som)*uForca;
    cor+=base*vec3(.026,.036,.045)*(.7+.6*n.x+.3*n.y);
    float nucleo=exp(-pow(max(abs(p.x-lamp.x)-1.,0.)/5.,2.)-pow(max(abs(p.y-lamp.y)-34.,0.)/6.,2.));
    float halo=exp(-d/64.);
    cor+=(vec3(1.,.96,.86)*nucleo*1.2+vec3(1.,.78,.44)*halo*.34)*uForca;
    float corte=abs(p.x-T.x*uCorte);
    cor*=1.-.55*(1.-smoothstep(.5,1.8,corte));
    cor=cor/(1.+cor*.32); cor=pow(max(cor,0.),vec3(.86));
    cor+=(acaso(g)-.5)/160.;
    gl_FragColor=vec4(cor,1.);
  }`;

  function compilar(gl, fragmento) {
    const p = gl.createProgram();
    for (const [tipo, fonte] of [[gl.VERTEX_SHADER, VERTICE], [gl.FRAGMENT_SHADER, fragmento]]) {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, fonte);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(s));
      }
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    const nomes = {};
    return { p, u: (n) => (n in nomes ? nomes[n] : (nomes[n] = gl.getUniformLocation(p, n))) };
  }

  function textura(gl, l, a, dados) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (l) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, l, a, 0, gl.RGBA, gl.UNSIGNED_BYTE, dados || null);
    return t;
  }

  /* Partes comuns: contexto, tamanho, textura de relevo e perda de contexto. */
  function base(canvas, relevo, principal) {
    const opcoes = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
    const gl = canvas.getContext('webgl', opcoes);
    if (!gl) return null;
    const b = { gl, larg: 0, alt: 0, dpr: 1, qualidade: 1, tex: null };

    b.iniciar = () => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      b.progRelevo = compilar(gl, relevo);
      b.prog = compilar(gl, principal);
      b.quadro = gl.createFramebuffer();
      b.tex = null;
    };

    /* Devolve true quando o tamanho mudou. */
    b.medir = (extras) => {
      const c = canvas.getBoundingClientRect();
      const l = Math.round(c.width), a = Math.round(c.height);
      if (!l || !a) return false;
      if (l === b.larg && a === b.alt && b.tex) return false;
      b.larg = l; b.alt = a;
      b.dpr = Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(2.4e6 / (l * a))) * b.qualidade;
      canvas.width = Math.round(l * b.dpr);
      canvas.height = Math.round(a * b.dpr);
      if (b.tex) gl.deleteTexture(b.tex);
      b.tex = textura(gl, canvas.width, canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.quadro);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, b.tex, 0);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(b.progRelevo.p);
      gl.uniform1f(b.progRelevo.u('uEsc'), 1 / b.dpr);
      if (extras) extras(b.progRelevo.u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return true;
    };

    b.usar = () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(b.prog.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, b.tex);
      gl.uniform2f(b.prog.u('uRes'), canvas.width, canvas.height);
      gl.uniform1f(b.prog.u('uDpr'), b.dpr);
    };

    try { b.iniciar(); } catch (erro) { console.warn('WebGL indisponível:', erro.message); return null; }
    return b;
  }

  function aoRecuperar(canvas, refazer) {
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', refazer);
  }

  /* As letras V, R e S feitas de tiras de fita, dentro de uma caixa qualquer. */
  function letras(cx, meia) {
    const vao = cx.l * 0.085 + meia * 1.1;
    const w = (cx.l - 2 * vao - meia * 2) / 3;
    const y0 = cx.y + meia, y1 = cx.y + cx.a - meia, ym = y0 + (y1 - y0) * 0.5;
    const x = (n) => cx.x + meia + n * (w + vao);
    const v = x(0), r = x(1), s = x(2);
    return [
      [v, y0, v + w * 0.5, y1], [v + w, y0, v + w * 0.5, y1],
      [r, y0, r, y1], [r, y0, r + w, y0], [r + w, y0, r + w, ym], [r + w, ym, r, ym], [r + w * 0.40 + meia * 0.62, ym + meia * 0.75, r + w, y1],
      [s + w, y0, s, y0], [s, y0, s, ym], [s, ym, s + w, ym], [s + w, ym, s + w, y1], [s + w, y1, s, y1],
    ];
  }

  function mural(canvas) {
    const b = base(canvas, REBOCO, MURAL);
    if (!b) return null;
    const gl = b.gl;
    const mao = document.createElement('canvas');
    const pincel = mao.getContext('2d');
    let texMao = null, maoMudou = true, fitas = new Float32Array(48);

    const estado = {
      cor: [1, 0.72, 0.11], fita: [0.12, 0.44, 0.84],
      faixas: 5, passo: new Float32Array(8), caminho: 0, soltas: new Float32Array(12),
      rolo: [-999, -999], sol: 0, plano: 0, meia: 30,
    };

    function limparMao() {
      pincel.fillStyle = '#000';
      pincel.fillRect(0, 0, mao.width, mao.height);
      maoMudou = true;
    }

    const api = {
      estado,
      /* caixa: onde as letras ficam, em px relativos ao canvas */
      medir(caixa) {
        const mudou = b.medir();
        if (mudou || !texMao) {
          mao.width = Math.max(2, Math.round(b.larg / 2.5));
          mao.height = Math.max(2, Math.round(b.alt / 2.5));
          if (texMao) gl.deleteTexture(texMao);
          texMao = textura(gl);
          limparMao();
        }
        estado.meia = Math.max(11, Math.min(caixa.l * 0.026, caixa.a * 0.085));
        letras(caixa, estado.meia).forEach((t, i) => fitas.set(t, i * 4));
      },
      tamanho: () => ({ l: b.larg, a: b.alt }),
      limparMao,
      /* menos pontos por quadro, para aparelhos lentos; vale a partir do próximo medir() */
      aliviar() { b.qualidade *= 0.72; b.larg = 0; },
      /* faixa pintada à mão, de um ponto a outro */
      pintar(x0, y0, x1, y1, larg, alt) {
        const k = mao.width / b.larg, w = larg / 2, h = alt / 2;
        pincel.setTransform(k, 0, 0, k, 0, 0);
        pincel.fillStyle = '#fff';
        pincel.fillRect(x1 - w, y1 - h, larg, alt);
        for (const s of [-1, 1]) {
          pincel.beginPath();
          pincel.moveTo(x0 - w, y0 + s * h); pincel.lineTo(x0 + w, y0 + s * h);
          pincel.lineTo(x1 + w, y1 + s * h); pincel.lineTo(x1 - w, y1 + s * h);
          pincel.fill();
        }
        pincel.setTransform(1, 0, 0, 1, 0, 0);
        maoMudou = true;
      },
      desenhar() {
        if (!b.tex || gl.isContextLost()) return;
        b.usar();
        const u = b.prog.u;
        gl.uniform1i(u('uReboco'), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texMao);
        if (maoMudou) {
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mao);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          maoMudou = false;
        }
        gl.uniform1i(u('uMao'), 1);
        gl.uniform3fv(u('uTinta'), estado.cor);
        gl.uniform3fv(u('uFitaCor'), estado.fita);
        gl.uniform1f(u('uFaixas'), estado.faixas);
        gl.uniform1fv(u('uPasso[0]'), estado.passo);
        gl.uniform1f(u('uCaminho'), estado.caminho);
        gl.uniform1f(u('uSol'), estado.sol);
        gl.uniform1f(u('uPlano'), estado.plano);
        gl.uniform1f(u('uMeia'), estado.meia);
        gl.uniform4fv(u('uFita[0]'), fitas);
        gl.uniform1fv(u('uSolta[0]'), estado.soltas);
        gl.uniform2fv(u('uRolo'), estado.rolo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
    aoRecuperar(canvas, () => { b.iniciar(); texMao = null; b.larg = 0; canvas.dispatchEvent(new Event('parede:refazer')); });
    return api;
  }

  function luz(canvas) {
    const b = base(canvas, RELEVO, LUZ);
    if (!b) return null;
    const gl = b.gl;
    const estado = { lampada: [200, 200], forca: 1, corte: 0.5 };
    const api = {
      estado,
      medir() {
        return b.medir((u) => {
          gl.uniform2f(u('uTam'), b.larg, b.alt);
          gl.uniform1f(u('uCorte'), estado.corte);
        });
      },
      tamanho: () => ({ l: b.larg, a: b.alt }),
      desenhar() {
        if (!b.tex || gl.isContextLost()) return;
        b.usar();
        const u = b.prog.u;
        gl.uniform1i(u('uRelevo'), 0);
        gl.uniform1f(u('uCorte'), estado.corte);
        gl.uniform1f(u('uForca'), estado.forca);
        gl.uniform2fv(u('uLamp'), estado.lampada);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
    aoRecuperar(canvas, () => { b.iniciar(); b.larg = 0; canvas.dispatchEvent(new Event('parede:refazer')); });
    return api;
  }

  window.Parede = { mural, luz, letras };
})();
