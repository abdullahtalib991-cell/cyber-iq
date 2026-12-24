'use strict';
// المؤثرات: خلفية الشفق، وضوء المؤشر، والميل ثلاثي الأبعاد، والجسيمات.
window.FX = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, cv = document.getElementById('aurora');
  const mouse = { x: .5, y: .5, tx: .5, ty: .5 }; let boost = 0;
  const gl = cv.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  if (gl) try {
    const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const fs = `precision mediump float;uniform vec2 r,m;uniform float t,b;
      float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*4375.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      float f(vec2 p){return n(p)*.55+n(p*2.1+3.)*.3+n(p*4.3+7.)*.15;}
      void main(){vec2 u=gl_FragCoord.xy/r;vec2 q=vec2(u.x*r.x/r.y,u.y)*1.5;float s=t*.07;
        vec2 w=vec2(f(q+s),f(q-s+5.2));float a=f(q+2.*w+vec2(s,-s*.6)),c=f(q*1.2-1.7*w+9.+s*.8);
        vec3 k=vec3(.035,.04,.095);k=mix(k,vec3(.02,.62,.72),smoothstep(.44,.8,a));k=mix(k,vec3(1.,.2,.46),smoothstep(.5,.82,c)*.85);k=mix(k,vec3(1.,.55,.2),smoothstep(.6,.9,a*c*2.1)*.75);
        float d=length((u-m)*vec2(r.x/r.y,1.));k+=vec3(.06,.3,.36)*exp(-d*d*9.);k*=.82+b*.5;float l=dot(k,vec3(.3,.59,.11));k*=min(1.,(.3+l*.12)/max(l,.01));k+=(h(gl_FragCoord.xy+t)-.5)*.025;gl_FragColor=vec4(k,1.);}`;
    const pr = gl.createProgram(); for (const [ty, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); }
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw 0; gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'p'), 2, gl.FLOAT, false, 0, 0);
    const U = k => gl.getUniformLocation(pr, k), ur = U('r'), um = U('m'), ut = U('t'), ub = U('b'); let last = 0;
    const paint = t => { gl.uniform2f(ur, cv.width, cv.height); gl.uniform2f(um, mouse.x, 1 - mouse.y); gl.uniform1f(ut, t / 1000 + 20); gl.uniform1f(ub, boost); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const size = () => { const k = Math.min(.4, 480 / innerWidth); cv.width = Math.max(120, innerWidth * k); cv.height = Math.max(120, innerHeight * k); gl.viewport(0, 0, cv.width, cv.height); paint(last); };
    addEventListener('resize', size); size();
    const loop = t => { requestAnimationFrame(loop); if (document.hidden || t - last < 33) return; last = t; mouse.x += (mouse.tx - mouse.x) * .06; mouse.y += (mouse.ty - mouse.y) * .06; boost *= .95; paint(t); };
    if (!calm) requestAnimationFrame(loop);
  } catch { cv.hidden = true; } else cv.hidden = true;

  addEventListener('pointermove', e => {
    mouse.tx = e.clientX / innerWidth; mouse.ty = e.clientY / innerHeight;
    const g = e.target.closest?.('.clay,.card,.opt'); if (g) { const r = g.getBoundingClientRect(); g.style.setProperty('--mx', e.clientX - r.x + 'px'); g.style.setProperty('--my', e.clientY - r.y + 'px'); }
    if (calm || e.pointerType === 'touch') return;
    const c = e.target.closest?.('.card'); for (const o of document.querySelectorAll('.card.tilt')) if (o !== c) { o.classList.remove('tilt'); o.style.transform = ''; }
    if (c) { const r = c.getBoundingClientRect(); c.classList.add('tilt'); c.style.transform = `perspective(700px) rotateX(${((.5 - (e.clientY - r.y) / r.height) * 10).toFixed(1)}deg) rotateY(${(((e.clientX - r.x) / r.width - .5) * 10).toFixed(1)}deg) translateY(-4px)`; }
    const st = document.querySelector('.stage'); if (st) st.style.transform = `rotateY(${((mouse.tx - .3) * 34).toFixed(1)}deg) rotateX(${((.45 - mouse.ty) * 24).toFixed(1)}deg)`;
  }, { passive: true });
  const COL = ['#1fe0e6', '#ff4b8b', '#ff9a4d', '#ffffff'];
  const bit = (x, y, dx, dy, ms, s) => { const e = document.createElement('i'); e.className = 'bit'; e.style.cssText = `width:${s}px;height:${s}px;background:${COL[Math.floor(Math.random() * 4)]}`; document.body.append(e); e.animate([{ transform: `translate(${x}px,${y}px) scale(1)`, opacity: 1 }, { transform: `translate(${x + dx}px,${y + dy}px) scale(.1) rotate(400deg)`, opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => e.remove(); };
  return {
    burst(el, n = 26, power = 170) { boost = Math.min(1, n / 30); if (calm || !el) return; const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, d = power * (.35 + Math.random()); bit(x, y, Math.cos(a) * d, Math.sin(a) * d * .8, 700 + Math.random() * 700, 5 + Math.random() * 9); } },
    plus(el, t) { if (calm || !el) return; const r = el.getBoundingClientRect(), e = document.createElement('b'); e.className = 'plus'; e.textContent = '+' + t; e.style.cssText = `left:${r.x + r.width / 2}px;top:${r.y}px`; document.body.append(e); e.animate([{ transform: 'translate(-50%,10px) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-34px) scale(1.2)', opacity: 1, offset: .35 }, { transform: 'translate(-50%,-92px) scale(1)', opacity: 0 }], { duration: 1300, easing: 'ease-out' }).onfinish = () => e.remove(); }
  };
})();
