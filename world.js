const TAU=Math.PI*2;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const color=h=>[(h>>16)/255,(h>>8&255)/255,(h&255)/255];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((n,i)=>n-b[i]);
const unit=a=>{const d=Math.hypot(...a)||1;return a.map(n=>n/d)};
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0);
function geo(fn,n,m){
  const vertices=[];
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){
    const a=fn(i/n,j/m),b=fn((i+1)/n,j/m),c=fn((i+1)/n,(j+1)/m),d=fn(i/n,(j+1)/m);
    vertices.push(a,b,c,a,c,d);
  }
  return vertices;
}
const sphere=geo((u,v)=>[Math.sin(v*Math.PI)*Math.cos(u*TAU),Math.cos(v*Math.PI),Math.sin(v*Math.PI)*Math.sin(u*TAU)],10,6);
const gem=geo((u,v)=>[(1-Math.abs(2*v-1))*Math.cos(u*TAU),2*v-1,(1-Math.abs(2*v-1))*Math.sin(u*TAU)],5,2);
const cone=geo((u,v)=>[(1-v)*Math.cos(u*TAU),v,(1-v)*Math.sin(u*TAU)],10,1);
const ring=geo((u,v)=>[(1+.12*Math.cos(v*TAU))*Math.cos(u*TAU),.12*Math.sin(v*TAU),(1+.12*Math.cos(v*TAU))*Math.sin(u*TAU)],18,5);
const arch=geo((u,v)=>[(1+.1*Math.cos(v*TAU))*Math.cos(u*Math.PI),(1+.1*Math.cos(v*TAU))*Math.sin(u*Math.PI),.12*Math.sin(v*TAU)],14,5);
const corners=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
const box=[[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]].flatMap(([a,b,c,d])=>[a,b,c,a,c,d].map(i=>corners[i]));
function add(out,mesh,x,y,z,sx,sy,sz,h,yr=0,xr=0,glow=0){
  const [r,g,b]=color(h),c=Math.cos(yr),s=Math.sin(yr),cx=Math.cos(xr),sxr=Math.sin(xr);
  for(let i=0;i<mesh.length;i+=3){
    const points=mesh.slice(i,i+3).map(([a,f,k])=>{
      const u=a*sx,v=f*sy*cx-k*sz*sxr,w=f*sy*sxr+k*sz*cx;
      return [x+u*c+w*s,y+v,z-u*s+w*c];
    });
    const normal=unit(cross(sub(points[1],points[0]),sub(points[2],points[0])));
    const light=.6+.4*Math.abs(dot(normal,[-.43,.84,.28]));
    for(const p of points)out.push(...p,r*light,g*light,b*light,glow);
  }
}
function view(eye,target){
  const z=unit(sub(eye,target)),x=unit(cross([0,1,0],z)),y=cross(z,x);
  return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
}
function perspective(aspect){
  const f=1/Math.tan(.52),n=.12,q=145;
  return [f/aspect,0,0,0,0,f,0,0,0,0,(n+q)/(n-q),-1,0,0,2*n*q/(n-q),0];
}
export function character(out,x,y,z,yaw,t,speed,palette,pose=''){
  const [cape,trim,skin]=palette;
  const swing=Math.sin(t*(speed>6?15:10))*Math.min(speed/5,1);
  const base=y+Math.abs(swing)*.05;
  const p=(mesh,a,b,c,dx,dy,dz,h,tilt=0,glow=0)=>add(out,mesh,x+a*Math.cos(yaw)+c*Math.sin(yaw),base+b,z-a*Math.sin(yaw)+c*Math.cos(yaw),dx,dy,dz,h,yaw,tilt,glow);
  p(sphere,0,.02,0,.53,.02,.4,0x283e40);
  for(const side of [-1,1]){
    const stride=swing*side;
    p(sphere,side*.2,.43,-stride*.19,.15,.36,.15,0x243955,stride*.55);
    p(sphere,side*.2,.15,-stride*.34+.05,.17,.14,.25,0x3b2d37);
    const arm=pose==='attack'&&side===1?-1.2:-stride*.9;
    p(sphere,side*.41,1.06,arm*.23,.14,.32,.14,trim,arm);
    p(sphere,side*.44,.84,arm*.42,.105,.11,.11,skin);
    if(side===1){
      p(box,.52,.86,arm*.47,.035,.55,.035,0x634631,arm);
      p(gem,.52,1.45,arm*.55,.14,.24,.14,0x8dffed,0,.7);
    }
  }
  p(sphere,0,1.03,0,.37,.47,.24,cape);
  p(sphere,0,.9,-.19,.39,.47,.1,cape,Math.sin(t*4)*.14);
  p(sphere,0,.84,.04,.37,.09,.25,0x473345);
  p(gem,0,.85,.27,.09,.078,.05,trim,0,.3);
  p(sphere,0,1.54,.04,.24,.24,.23,skin);
  for(const side of [-1,1])p(sphere,side*.085,1.57,.242,.029,.038,.022,0x1d2742);
  p(sphere,0,1.71,0,.39,.061,.34,cape);
  p(cone,0,1.71,0,.268,.42,.26,cape,-.19);
  p(sphere,0,1.77,.005,.27,.045,.245,trim);
}
export function world(canvas,map,zone){
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true});
  if(!gl)throw Error('WebGL 不可用。请启用浏览器硬件加速或更换浏览器。');
  const program=gl.createProgram();
  for(const [type,source] of [
    [gl.VERTEX_SHADER,'attribute vec3 p,c;attribute float e;uniform mat4 v,m;uniform mediump float t;varying mediump vec3 k;varying mediump float d,f;void main(){vec3 a=p;if(e<-.5)a.y+=.09*sin(a.x*.7+a.z*.45+t*2.);if(e< -1.5)a.x+=.10*sin(a.z*.5+t*2.);vec4 q=v*vec4(a,1.);gl_Position=m*q;d=-q.z;k=c;f=e;}'],
    [gl.FRAGMENT_SHADER,'precision mediump float;varying vec3 k;varying float d,f;uniform vec3 fog;uniform float t,sun;void main(){vec3 c=k*sun;if(f>0.)c+=k*f*(.28+.18*sin(t*3.));if(f<-.5&&f> -1.5)c+=vec3(.025,.055,.065)*sin(t*2.+d*.9);gl_FragColor=vec4(mix(c,fog,smoothstep(27.,106.,d)),1.);}']
  ]){
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
  const p=gl.getAttribLocation(program,'p'),c=gl.getAttribLocation(program,'c'),e=gl.getAttribLocation(program,'e');
  const uniforms=Object.fromEntries(['v','m','t','fog','sun'].map(k=>[k,gl.getUniformLocation(program,k)]));
  const staticBuffer=gl.createBuffer(),dynamicBuffer=gl.createBuffer(),terrain=[],obstacles=[];
  let seed=123;
  const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296};
  const path=(x,z)=>Math.abs(x-Math.sin(z*.12)*2)<2.45;
  const river=(x,z)=>z>9&&z<12&&Math.abs(x)>2.7;
  const height=(x,z)=>path(x,z)?0:river(x,z)?-.65:.39*Math.sin(x*.37)*Math.sin(z*.4);
  const tile=(x,z,h)=>{const coords=[[x,z],[x+1,z],[x+1,z+1],[x,z+1]];for(const i of [0,1,2,0,2,3]){const [a,b]=coords[i];terrain.push(a,height(a,b),b,...color(h),0)}};
  const palette=zone.floor;
  for(let x=-31;x<31;x++)for(let z=-29;z<43;z++){
    const colors=path(x,z)?[0xb99a65,0xc8aa77,0xbda179]:palette;
    tile(x,z,colors[Math.floor(random()*colors.length)]);
  }
  add(terrain,box,0,-.4,10.5,31,.08,1.42,zone.water,0,0,-1);
  for(let j=0;j<13;j++)add(terrain,box,0,.075,9+j*.24,2.9,.09,.11,0xa67649);
  for(const edge of [-2.85,2.85]){
    add(terrain,box,edge,.72,10.45,.065,.055,1.71,0x6f483c);
    for(const z of [8.9,10.5,12])add(terrain,box,edge,.39,z,.09,.43,.09,0x935c45);
  }
  for(let i=0;i<22;i++){
    const x=(random()-.5)*106,z=29+random()*45,y=random()*6;
    add(terrain,cone,x,y-2,z,6+random()*10,7+random()*15,5+random()*8,zone.cliff,random()*6);
  }
  const craterX=-13,craterZ=27;
  if(zone.kind==='volcano'){
    const skins=[0x654257,0x885275,0x4f3e57,0xa46266];
    for(let i=0;i<12;i++){
      const a=i*TAU/12,b=(i+1)*TAU/12;
      const point=(angle,r,y)=>[craterX+r*Math.cos(angle),y,craterZ+r*Math.sin(angle)];
      const lo=point(a,11,0),hi=point(a,3.6,14),nextLo=point(b,11,0),nextHi=point(b,3.6,14);
      for(const v of [lo,hi,nextLo,hi,nextHi,nextLo])terrain.push(...v,...color(skins[i%4]),0);
      add(terrain,sphere,hi[0],hi[1]-.12,hi[2],1.2,.65,1.38,0xff6b3c,0,0,.65);
    }
    for(let i=0;i<9;i++)add(terrain,sphere,-11+i*.51,10.8-i*1.32,23-i*.15,1.7,.65,.4,0xff692e,0,0,1);
    for(const side of [-1,1]){
      for(let j=0;j<5;j++)add(terrain,gem,side*(2.5+j*.63),.45+j*.17,21+j*.41,.45,.85+j*.19,.58,0x77577d);
      add(terrain,box,side*2.85,1.45,23,.28,1.5,.28,0x512f43);
      add(terrain,gem,side*2.85,3.1,23,.28,.45,.28,0xffbd64,0,0,.9);
    }
    add(terrain,arch,0,.06,24,3.2,4.3,1.1,0x73506b);
    for(let i=0;i<8;i++)add(terrain,gem,-8-i*.23,-.05,11+i*.52,1.3,.4,1.7,0x6c85a0,i);
    add(terrain,box,-8,1.1,11.7,.95,1.1,.19,0x7bd8ed,0,0,-1);
  }
  if(zone.kind==='temple'||zone.kind==='space'){
    for(const side of [-1,1])for(const z of [4,16,23,30]){
      add(terrain,box,side*3.3,1.6,z,.35,1.55,.38,zone.cliff);
      add(terrain,gem,side*3.3,3.6,z,.35,.58,.35,0xaaedfa,0,0,.85);
    }
    add(terrain,arch,0,0,22,3.1,4,2.7,zone.cliff);
    add(terrain,arch,0,0,28,3.1,4,2.7,zone.cliff);
    if(zone.kind==='space'){
      add(terrain,sphere,20,22,43,6.1,6.1,6.1,0xdd92ce,0,0,.24);
      add(terrain,ring,20,22,43,8.4,.65,8.4,0xefcfaf,.3,.33,.45);
      for(let i=0;i<18;i++)add(terrain,gem,(random()-.5)*79,8+random()*18,33+random()*32,.1,.16,.1,0xfff3c4,0,0,1);
    }
  }
  for(let i=0;i<105;i++){
    const x=(random()-.5)*58,z=(random()-.25)*65;
    if(Math.abs(x)<11||river(x,z))continue;
    const y=height(x,z),r=.75+random()*1.25;
    if(zone.kind==='town'||zone.kind==='city'){
      add(terrain,box,x,y+1.55,z,r,1.55,r,zone.kind==='city'?0xa5c4cf:0xe3ba88);
      add(terrain,cone,x,y+3.05,z,r*1.62,r*1.4,r*1.62,0x88465b,Math.PI/4);
      add(terrain,box,x,y+1.36,z-r-.03,r*.48,.42,.03,0xffca72,0,0,.36);
    }else{
      add(terrain,cone,x,y,z,.32,r*2.8,.32,0x735240);
      for(let j=0;j<3;j++)add(terrain,sphere,x+Math.cos(j*2)*r*.4,y+r*(1.9+j*.27),z+Math.sin(j*2)*r*.4,r,.74*r,r,zone.leaf[j]);
    }
    obstacles.push({x,z,r:r*.75});
  }
  for(let i=0;i<230;i++){
    const x=(random()-.5)*55,z=(random()-.28)*58,y=height(x,z);
    if(path(x,z)||river(x,z))continue;
    if(i%7===0)add(terrain,gem,x,y+.32,z,.48,.6,.38,zone.cliff,random()*6);
    else{
      add(terrain,cone,x,y,z,.07,.32,.07,zone.leaf[1],0,0,-2);
      if(i%3===0)add(terrain,sphere,x,y+.28,z,.13,.085,.13,[0xf59eb8,0xf9dc70,0xf2d3fe][Math.floor(random()*3)],0,0,-2);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,staticBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(terrain),gl.STATIC_DRAW);
  const clouds=Array.from({length:17},()=>[(random()-.5)*95,14+random()*10,random()*65,2+random()*4]);
  const ctx=map.getContext('2d');
  function draw(buffer,count){
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(const [loc,size,offset] of [[p,3,0],[c,3,12],[e,1,24]]){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,28,offset)}
    gl.drawArrays(gl.TRIANGLES,0,count);
  }
  function render(state,t){
    const {player,actors,yaw,pitch,distance,quality,weather}=state;
    const ratio=Math.min(devicePixelRatio,quality==='high'?1.7:quality==='low'?.8:1.15);
    const w=Math.round(canvas.clientWidth*ratio),h=Math.round(canvas.clientHeight*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const target=[player.x,player.y+1.35,player.z+.65];
    const eye=[target[0]+Math.sin(yaw)*distance,target[1]+Math.sin(pitch)*distance,target[2]-Math.cos(yaw)*distance];
    eye[1]=Math.max(eye[1],height(eye[0],eye[2])+.65);
    const sun=weather==='night'?.52:1;
    const fog=color(weather==='night'?0x27385a:zone.sky);
    gl.viewport(0,0,w,h);gl.clearColor(...fog,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uniforms.v,false,view(eye,target));gl.uniformMatrix4fv(uniforms.m,false,perspective(w/Math.max(h,1)));gl.uniform1f(uniforms.t,t);gl.uniform1f(uniforms.sun,sun);gl.uniform3fv(uniforms.fog,fog);
    draw(staticBuffer,terrain.length/7);
    const dynamic=[];
    add(dynamic,sphere,-27,32,57,3,3,3,0xffda86,0,0,.4);
    if(quality!=='low'&&zone.kind!=='space') for(const [x,y,z,r] of clouds.slice(0,quality==='high'?17:10))for(let i=0;i<3;i++)add(dynamic,sphere,x+i*r*.67+Math.sin(t*.06+z)*3,y+i*.33,z,r,r*.35,r*.63,0xffffff);
    for(const a of actors){
      const ground=height(a.x,a.z);
      if(a.type==='npc')character(dynamic,a.x,ground,a.z,Math.PI,t,0,a.palette);
      else if(a.type==='enemy'){
        const boss=a.boss?1.75:1,bob=Math.sin(t*5)*.13;
        add(dynamic,sphere,a.x,ground+.88*boss+bob,a.z,boss*.67,boss*.83,boss*.6,a.flash>t?0xffcc9e:a.boss?0x50395e:0x8d424d);
        for(const d of [-1,1]){
          add(dynamic,cone,a.x+d*.38*boss,ground+1.3*boss+bob,a.z,.23*boss,.62*boss,.22*boss,0xeca362,d*.2);
          add(dynamic,gem,a.x+d*.24*boss,ground+1.06*boss+bob,a.z-.52*boss,.1,.14,.08,0xffde73,0,0,1);
        }
        if(a.shield)add(dynamic,ring,a.x,ground+.85,a.z,boss*.8,.25,boss*.8,0x9cfffa,t,1.1,.75);
      }else{
        const pulse=Math.sin(t*3)*.17;
        add(dynamic,ring,a.x,ground+.08,a.z,.75,.34,.75,a.color??0x6de5da,t,0,.3);
        const mesh=a.shape==='sphere'?sphere:a.shape==='box'?box:a.shape==='ring'?ring:a.shape==='pole'?cone:gem;
        add(dynamic,mesh,a.x,ground+.78+pulse,a.z,.29,a.shape==='pole'?1.05:.45,.29,a.color??0x6de5da,t*.75,0,.65);
      }
    }
    if(state.guarding)add(dynamic,ring,player.x,player.y+.85,player.z,.81,.27,.81,0x80d8ff,t,1.02,.6);
    if(state.effect&&state.effect.end>t){
      const f=1-(state.effect.end-t)/.55;
      for(let i=0;i<12;i++){
        const a=i*TAU/12+t*3;
        add(dynamic,gem,player.x+Math.cos(a)*f*3,player.y+.55+Math.sin(f*Math.PI)*.6,player.z+Math.sin(a)*f*3,.08,.22,.09,state.effect.color,a,0,1);
      }
    }
    if(weather==='rain'||weather==='snow')for(let i=0;i<36;i++){
      const x=player.x+Math.sin(i*124.7)*14,z=player.z+Math.cos(i*93.1)*14,y=8-((t*(weather==='rain'?7:1.4)+i*.77)%8);
      add(dynamic,gem,x,y,z,.028,weather==='rain'?.22:.045,.028,0xe9fbff,0,0,.4);
    }
    character(dynamic,player.x,player.y,player.z,player.facing,t,player.speed,player.pose==='wardrobe'?[0xab3f77,0xffdd8e,0xf1ba8a]:state.palette,player.pose);
    gl.bindBuffer(gl.ARRAY_BUFFER,dynamicBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(dynamic),gl.DYNAMIC_DRAW);draw(dynamicBuffer,dynamic.length/7);
    ctx.clearRect(0,0,144,144);ctx.fillStyle='#183d48';ctx.fillRect(0,0,144,144);ctx.fillStyle='#94a674';ctx.fillRect(65,10,14,124);ctx.fillStyle='#508d9c';ctx.fillRect(0,83,144,7);ctx.fillStyle='#d5ac67';ctx.fillRect(65,82,14,9);
    const mark=(x,z,h,r)=>{ctx.fillStyle=h;ctx.beginPath();ctx.arc(72+x*2.2,112-z*2.3,r,0,TAU);ctx.fill();};
    for(const a of actors)mark(a.x,a.z,a.type==='enemy'?'#fb756a':a.type==='npc'?'#ffd989':'#78f4de',3);
    mark(player.x,player.z,'white',4);
  }
  return {render,height,move(x,z){return Math.abs(x)<29&&z>-24&&z<40&&!river(x,z)&&!obstacles.some(o=>Math.hypot(o.x-x,o.z-z)<o.r+.22)},dispose(){gl.deleteBuffer(staticBuffer);gl.deleteBuffer(dynamicBuffer);gl.deleteProgram(program)}};
}
export const limit=clamp;
