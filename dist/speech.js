const tokens=text=>String(text).normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu)??[];
export function matchText(target,actual){
  const a=tokens(target).slice(0,250),b=tokens(actual).slice(0,250);
  const d=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>!i?j:!j?i:0));
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(a[i-1]!==b[j-1]));
  const correct=[],missing=[],extra=[],changed=[];
  let i=a.length,j=b.length;
  while(i||j){
    if(i&&j&&d[i][j]===d[i-1][j-1]+Number(a[i-1]!==b[j-1])){
      if(a[i-1]===b[j-1])correct.unshift(a[i-1]);
      else changed.unshift({expected:a[i-1],actual:b[j-1]});
      i--;j--;
    }else if(i&&d[i][j]===d[i-1][j]+1){missing.unshift(a[--i]);}
    else{extra.unshift(b[--j]);}
  }
  return {score:a.length?1-d[a.length][b.length]/Math.max(a.length,b.length):0,correct,missing,extra,changed,complete:a.length>0&&d[a.length][b.length]===0};
}
export class AudioEngine{
  init(){if(!this.ctx){this.ctx=new AudioContext();this.music=this.ctx.createGain();this.music.connect(this.ctx.destination);this.fx=this.ctx.createGain();this.fx.connect(this.ctx.destination);}void this.ctx.resume();}
  update(settings){this.settings=settings;if(!this.ctx)return;this.music.gain.setTargetAtTime(settings.music*(this.ducked?.22:1),this.ctx.currentTime,.08);this.fx.gain.value=settings.fx;}
  duck(value){this.ducked=value;if(this.settings)this.update(this.settings);}
  tone(hz,length,volume=.1,kind='sine',bus=this.fx,delay=0){
    if(!this.ctx||this.ctx.state!=='running')return;
    const at=this.ctx.currentTime+delay,o=this.ctx.createOscillator(),g=this.ctx.createGain();
    o.type=kind;o.frequency.value=hz;g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(volume,at+.016);g.gain.exponentialRampToValueAtTime(.0001,at+length);
    o.connect(g);g.connect(bus);o.start(at);o.stop(at+length);
  }
  sound(name){const tune={ok:[523,659,784],bad:[260,165],jump:[310,520],hit:[115,75],magic:[440,660,880],step:[84],loot:[690,900],level:[393,523,659,784],hurt:[83,62]}[name]??[340];tune.forEach((n,i)=>this.tone(n,.16,name==='step'?.03:.13,name==='hit'?'triangle':'sine',this.fx,i*.055));}
  tick(time,zone,battle){if(time<(this.beat??0)||!this.ctx)return;const notes=battle?[110,147,165,131]:[[262,330,392,440],[294,370,440,494],[220,262,330,349],[196,294,349,392],[147,220,294,370],[330,392,440,523]][zone%6];const step=this.step??0;this.tone(notes[step%notes.length],battle?.31:.83,.085,'sine',this.music);if(step%4===0)this.tone(notes[0]/2,.9,.055,'triangle',this.music);this.step=step+1;this.beat=time+(battle?.26:.62);}
}
export function createSpeech(settings,audio,caption,status){
  let generation=0,activeRecognition=null;
  const synth=window.speechSynthesis;
  function stop(){generation++;synth?.cancel();audio.duck(false);caption('','');}
  function play(items,voice={}) {
    stop();
    const sequence=Array.isArray(items)?items:[items],id=generation;
    function next(i){
      if(id!==generation)return;
      const item=sequence[i];
      if(!item){audio.duck(false);return;}
      caption(item.en,item.zh);
      if(!synth||!item.en){audio.duck(false);status('当前浏览器没有可用的英语朗读');return;}
      const voices=synth.getVoices(),accent=settings.accent;
      const exact=voices.filter(v=>v.lang.toLowerCase()===accent.toLowerCase()),fallback=voices.filter(v=>v.lang.startsWith('en'));
      const options=exact.length?exact:fallback;
      const utterance=new SpeechSynthesisUtterance(item.en);
      utterance.lang=options[0]?.lang??accent;
      if(options.length)utterance.voice=options[(voice.index??0)%options.length];
      if(!exact.length&&voices.length)status('所选口音不可用，正在使用可用英语语音');
      utterance.rate=settings.rate;utterance.volume=settings.voice;utterance.pitch=voice.pitch??1;
      utterance.onstart=()=>{if(id===generation)audio.duck(true)};
      utterance.onend=()=>next(i+1);
      utterance.onerror=e=>{if(id===generation){audio.duck(false);if(!['interrupted','canceled'].includes(e.error))status('朗读失败，请检查系统英语语音');}};
      synth.speak(utterance);
    }
    next(0);
  }
  function recognize(){
    stop();
    const Recognizer=window.SpeechRecognition??window.webkitSpeechRecognition;
    if(!Recognizer||!window.isSecureContext)return Promise.reject(Error('此浏览器或网址不支持麦克风识别'));
    if(activeRecognition)return Promise.reject(Error('正在识别，请等待本次朗读结束'));
    return new Promise((resolve,reject)=>{
      const recognition=new Recognizer();
      activeRecognition=recognition;
      recognition.lang=settings.accent;recognition.interimResults=false;
      let completed=false;
      const timer=setTimeout(()=>{if(!completed){completed=true;activeRecognition=null;recognition.abort();reject(Error('识别超时'));}},16000);
      const finish=()=>{clearTimeout(timer);activeRecognition=null;};
      recognition.onresult=e=>{if(completed)return;completed=true;finish();resolve(e.results[e.resultIndex??0][0].transcript);};
      recognition.onerror=e=>{if(completed)return;completed=true;finish();reject(Error('识别失败（'+e.error+'）'));};
      recognition.onend=()=>{if(completed)return;completed=true;finish();reject(Error('没有收到朗读文本'));};
      try{recognition.start();}catch(e){completed=true;finish();reject(e);}
    });
  }
  return {play,stop,recognize,cancelRecognition:()=>activeRecognition?.abort(),pause:()=>{synth?.pause();audio.duck(false)},resume:()=>{if(synth?.paused){synth.resume();if(synth.speaking)audio.duck(true)}}};
}
