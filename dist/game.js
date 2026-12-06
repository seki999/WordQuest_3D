import {world,limit} from './world.js';
import {readVocabulary,validateRows,validateCampaign,record,pickEntry,saveRead,saveWrite,intervalDays,methods} from './data.js';
import {AudioEngine,createSpeech,matchText} from './speech.js';

const $=id=>document.getElementById(id);
const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
const button=(text,fn)=>{const el=node('button',text);el.onclick=fn;return el;};
const row=(...elements)=>{const el=node('div');el.className='row';el.append(...elements);return el;};
const canvas=$('world'),dialog=$('panel'),content=$('content'),map=$('map');
const audio=new AudioEngine();
const defaults={accent:'en-US',rate:1,voice:1,music:.32,fx:.5,sub:'both',quality:'medium',weather:'day',fps:false,distance:7.2,intervals:intervalDays};
const saves=saveRead(),keys=new Set();
const base=()=>({name:'旅者',xp:0,gold:0,hp:100,mp:100,chapter:0,unlocked:0,stage:0,completed:[],location:[0,-5],regions:{},records:{},entries:[],notes:[],items:{potion:1,scroll:2,crystal:0},gear:0,robe:0,settings:{...defaults},treasure:[],defeated:0});
let slot=String(saves.active||1),hero,started=false,engine,actors=[],zone,pack,starter,activeTask,near,lastTime=0,toastTimer,lastRender=0,drag,joystick=[0,0],yaw=0,pitch=.42,lastStep=0,guardUntil=0,dodgeUntil=0,attackUntil=0,effect;
const player={x:0,y:0,z:-5,facing:0,speed:0,vy:0,pose:''};
let subtitles=['',''];
const colors=[[0x3157a6,0xf4bf6a,0xf2bc89],[0xa53f75,0xffdf85,0xf2bc89],[0x25876f,0xc7ffd6,0xc89670]];
const spells={
  spark:{name:'语言闪耀',cost:20,damage:34,color:0x9afaf9},
  fire:{name:'熔火术',cost:26,damage:43,color:0xff8a49,price:35},
  ice:{name:'凝霜术',cost:24,damage:24,color:0x99dfff,slow:3,price:30},
  thunder:{name:'雷鸣术',cost:31,damage:49,color:0xe3b8ff,slow:1.2,price:45},
  heal:{name:'愈合术',cost:28,heal:42,color:0x9affb2,price:35}
};
const speakVoice=()=>zone.npc.voice;
const loc=()=>[player.x,player.z];
const dist=(a,b=player)=>Math.hypot(a.x-b.x,a.z-b.z);
function notify(text){$('notice').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('notice').textContent='',4300);}
function caption(en,zh){
  if(en||zh)subtitles=[en,zh];
  const mode=hero.settings.sub;
  $('subtitles').textContent=!en&&!zh?'':mode==='both'?[en,zh].filter(Boolean).join('\n'):mode==='en'?en:mode==='zh'?zh:'';
}
const speech=createSpeech(new Proxy({}, {get:(_,key)=>hero.settings[key]}),audio,caption,notify);
function speechItem(en,zh=''){return {en,zh};}
function play(en,zh='',voice=speakVoice()){speech.play(speechItem(en,zh),voice);}
function save(){
  if(!hero)return;
  hero.location=loc();
  saves.active=slot;saves.slots[slot]=hero;
  try{saveWrite(saves);}catch{notify('存档空间不足。请导出当前存档。');}
}
const level=()=>1+Math.floor(hero.xp/100);
const equippedSpell=()=>spells[hero.spell]??spells.spark;
function reward(xp,gold){
  const before=level();hero.xp+=xp;hero.gold+=gold;
  if(level()>before){hero.hp=100;hero.mp=100;audio.sound('level');burst(0xffe189);notify('升级！达到 Lv. '+level());}
  save();
}
function learn(entry,method,score){
  hero.records[entry.id]=record(hero.records[entry.id],method,score,Date.now(),hero.settings.intervals);
  if(score>=.8)reward(12,4);else save();
}
function open(title,...els){
  speech.cancelRecognition();
  keys.clear();joystick=[0,0];$('stick').firstElementChild.style.transform='';
  content.replaceChildren();const close=button('关闭',()=>dialog.close());close.className='close';
  content.append(close,node('h2',title),...els);if(!dialog.open)dialog.showModal();
}
function formInput(placeholder,check){
  const form=node('form'),input=node('input');input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);input.required=true;input.autocomplete='off';
  const submit=node('button','确认');submit.type='submit';form.append(input,submit);
  form.onsubmit=e=>{e.preventDefault();check(input.value,input);};return form;
}
function selectedEntries(){return hero.entries.length?hero.entries:starter.entries;}
function targetEntry(word){return selectedEntries().find(e=>e.word.toLowerCase()===word)??starter.entries.find(e=>e.word===word)??selectedEntries()[0];}
function campaignEntry(index=0){return targetEntry(zone.words[index%zone.words.length]);}
function buildActors(){
  const npc={id:'guide',type:'npc',x:1,z:-3,name:zone.npc.name,palette:zone.npc.palette};
  const scenery=[npc,{id:'dispatch',name:'巡回委托碑',type:'item',x:-4,z:0,color:0x8de9f9,shape:'box'}];
  if(hero.stage===1){
    const names=zone.kind==='volcano'?['bulb','coil','pole']:zone.words.slice(0,3);
    names.forEach((word,i)=>scenery.push({id:word,type:'item',name:word,x:[-4,0,4][i],z:[15,16,15][i],shape:['sphere','ring','pole'][i],color:[0xffdb71,0xeaa3ff,0x7ffbdf][i]}));
    scenery.push(makeEnemy(false,0,12.7));
  }
  if(hero.stage===2)scenery.push({id:'rune',type:'item',name:'字母机关',x:0,z:19,color:0x81bddf,shape:'box'});
  if(hero.stage===3)scenery.push({id:'altar',type:'item',name:'回声祭坛',x:0,z:24,color:0xc4a2ff});
  if(hero.stage===4)scenery.push(makeEnemy(true,0,29));
  if(hero.stage>=5)scenery.push({id:'portal',type:'item',name:'章节传送门',x:0,z:34,color:0xffd48c,shape:'ring'});
  if(!hero.treasure.includes(hero.chapter))scenery.push({id:'cache',type:'item',name:'隐秘宝箱',x:8,z:6,shape:'box',color:0xffa756});
  actors=scenery;
}
function makeEnemy(boss,x,z){
  const hp=boss?128:40;
  return {id:boss?'boss':'sentinel',type:'enemy',boss,x,z,name:boss?zone.enemy:'裂隙蠕虫',hp,max:hp,shield:boss,cooldown:0};
}
function setChapter(chapter,reset=false){
  hero.regions??={};
  if(reset)hero.regions[hero.chapter]={stage:hero.stage,location:loc()};
  hero.chapter=chapter;zone=pack.zones[chapter];
  if(reset){
    const visit=hero.regions[chapter];
    hero.stage=visit?.stage??(hero.completed.includes(chapter)?5:0);
    hero.location=visit?.location??[0,-5];
  }
  [player.x,player.z]=hero.location;player.y=0;player.vy=0;player.facing=0;yaw=0;pitch=.42;activeTask=null;
  engine?.dispose();engine=world(canvas,map,zone);buildActors();
  $('region').textContent='LEXORIA / '+zone.name;updateHud();
}
function setStage(stage){hero.stage=stage;buildActors();save();updateHud();}
function burst(color){effect={color,end:lastTime+.55};}
function updateHud(){
  $('level').textContent='Lv. '+level()+' · '+hero.name+' · '+hero.gold+' 金币';
  $('hp').value=hero.hp;$('mp').value=hero.mp;$('xp').value=hero.xp%100;
  document.querySelector('[data-act="magic"]').lastChild.textContent=' '+equippedSpell().name;
  const titles=['寻找向导','跨桥寻物','字母机关','回声祭坛','裂隙决战','语言归来'];
  const goals=['靠近营地的 '+zone.npc.name+'，按 E 交谈。','听取指令，过桥寻找正确物品。F 重播。','前往河对岸的字母机关，排列符文。','在祭坛朗读例句，也可输入英文。','靠近守卫，先破盾，再用快捷栏战斗。','前往道路尽头的传送门。'];
  $('quest').textContent=titles[hero.stage];$('objective').textContent=goals[hero.stage];
}
function ensureAudio(){try{audio.init();audio.update(hero.settings);}catch{}}
function listenOrder(){
  const word=zone.kind==='volcano'?'bulb':zone.words[0];
  if(zone.kind==='city')play('Passengers staying at the inn should collect their room keys after crossing the bridge.');
  else play('Cross the bridge and bring me the '+word+'.');
}
function reviewPlayback(e){
  speech.play([speechItem(e.word,e.meaning),speechItem(e.collocation,e.collocationZh),speechItem(e.example,e.exampleZh)].filter(item=>item.en));
}
function dialogue(){
  if(hero.stage!==0){
    open(zone.npc.name,node('p',zone.story),row(button('重听指令',listenOrder),button('离开',()=>dialog.close())));return;
  }
  const reply=node('p','“Can you help me restore the lost words?”');
  const accept=()=>{setStage(1);dialog.close();listenOrder();notify('任务已接受 · 观察物品，必要时按 F 重听');};
  const assess=text=>{if(/\b(yes|help|ready|will|can)\b/i.test(text))accept();else reply.textContent='Try: Yes, I can help.';};
  open(zone.npc.name,node('p',zone.story),reply,row(button('Yes, I can help.',accept),button('让我听一次',()=>play('Can you help me restore the lost words?','你能帮我找回失落的语言吗？')),button('麦克风回答',async()=>{
    try{reply.textContent='正在听…';const text=await speech.recognize();if(dialog.open&&reply.isConnected)assess(text);}catch(e){reply.textContent=e.message+'。可用下方输入。';}
  })),formInput('输入英文回答',assess));
  play('Can you help me restore the lost words?','你能帮我找回失落的语言吗？');
}
function spelling(entry,onSuccess,shield=false){
  let built='';
  const label=node('p','已排列：'),message=node('p',entry.meaning);
  const letters=[...entry.word].map((letter,i)=>({letter,i,sort:Math.sin(i*17+entry.word.length)})).sort((a,b)=>a.sort-b.sort);
  const rack=row(...letters.map(({letter})=>{
    const b=button(letter,()=>{b.disabled=true;built+=letter;label.textContent='已排列：'+built;});return b;
  }));
  const check=text=>{
    const exact=matchText(entry.word,text).complete;
    learn(entry,'spell',Number(exact));audio.sound(exact?'ok':'bad');
    if(exact){dialog.close();burst(0x80eaff);onSuccess();}
    else message.textContent='机关仍未开启。检查字母顺序再试。';
  };
  open(shield?'破盾符文':'字母机关',message,label,rack,row(button('提交符文',()=>check(built)),button('清空',()=>{built='';label.textContent='已排列：';for(const b of rack.children)b.disabled=false;}),button('听单词',()=>play(entry.word))),formInput('或键入完整单词',check));
}
function ritual(entry,onSuccess=()=>{},free=false){
  const en=entry.example||entry.word,zh=entry.exampleZh||entry.meaning;
  const output=node('p','点击麦克风才启动。浏览器可能将语音发至其在线识别服务。'),feedback=node('div');
  const assess=(actual,spoken)=>{
    const a=matchText(en,actual);
    output.textContent=(spoken?'识别文本：':'输入文本：')+actual;
    feedback.replaceChildren(node('p','文本匹配度 '+Math.round(a.score*100)+'% · 正确 '+a.correct.length+' 词'),node('p','遗漏：'+(a.missing.join(', ')||'—')+'　多余：'+(a.extra.join(', ')||'—')),node('p','重读：'+(a.changed.map(c=>c.expected+'（听到 '+c.actual+'）').join(', ')||'—')));
    learn(entry,spoken?'speak':'sentence',a.score);audio.sound(a.complete?'ok':'bad');
    if(a.complete){burst(0x9dfcf4);if(!free)onSuccess();else feedback.append(node('p','练习完成。'));}
    else feedback.append(node('p','按目标顺序练习完整句子。'));
  };
  const mic=button('启动麦克风',async()=>{
    mic.disabled=true;output.textContent='正在听，请朗读…';
    try{const text=await speech.recognize();if(dialog.open&&output.isConnected)assess(text,true);}catch(e){output.textContent=e.message+'。请使用英文输入继续。';}finally{mic.disabled=false;}
  });
  open(free?'麦克风与朗读练习':'回声祭坛',node('p',en),node('p','这里的分数衡量识别文本与目标句子的匹配程度。'),row(mic,button('标准发音',()=>play(en,zh))),output,feedback,formInput('替代训练：输入目标英文',text=>assess(text,false)));
}
function finishRitual(){
  dialog.close();hero.items.crystal++;hero.mp=100;reward(24,12);setStage(4);play('The seal is open. The guardian awaits.','封印已开。守卫正在等待。');
}
function useActor(actor){
  if(!started||dialog.open||!actor)return;
  ensureAudio();
  if(actor.id==='guide')return dialogue();
  if(actor.id==='dispatch'){
    const entries=selectedEntries();
    const entry=pickEntry(entries,hero.records);
    const choices=methods.filter(m=>m==='combine'?entry.collocation:m==='sentence'?entry.example:true);
    const method=choices.sort((a,b)=>(hero.records[entry.id]?.skills[a]?.correct??0)-(hero.records[entry.id]?.skills[b]?.correct??0))[0];
    open(actor.name,node('p','根据词库和复习计划生成的委托。任务练习会分词性和词义保存。'),row(button('接受委托',()=>training(method,entry))));
    return;
  }
  if(actor.id==='cache'){
    hero.treasure.push(hero.chapter);hero.items.potion++;hero.items.scroll++;
    reward(18,20);actors=actors.filter(a=>a!==actor);audio.sound('loot');burst(0xffd086);notify('隐秘宝箱：治疗药水、提示卷轴及金币');return;
  }
  if(actor.id==='rune')return spelling(campaignEntry(),()=>{reward(18,10);setStage(3);});
  if(actor.id==='altar')return ritual(campaignEntry(zone.kind==='volcano'?0:1),finishRitual);
  if(actor.id==='portal'){
    const next=hero.chapter+1;
    if(next<pack.zones.length){hero.unlocked=Math.max(hero.unlocked,next);setChapter(next,true);save();notify(zone.name);}
    else panel('词库');return;
  }
  if(actor.type==='enemy'){
    if(actor.shield)return spelling(campaignEntry(zone.kind==='volcano'?2:0),()=>{actor.shield=false;actor.cooldown=lastTime+2.8;notify('护盾已破。按 1 攻击，2 防御，3 闪避，4 魔法');audio.sound('magic');});
    return combat('attack');
  }
  if(hero.stage===1){
    const word=zone.kind==='volcano'?'bulb':zone.words[0],entry=targetEntry(word);
    const correct=actor.id===word;
    learn(entry,'listen',Number(correct));audio.sound(correct?'loot':'bad');
    if(!correct){notify('装置没有响应。按 F 再听一次指令。');return;}
    learn(entry,'visual',1);hero.items.crystal++;setStage(2);reviewPlayback(entry);burst(0xffd086);notify('物品已收集。向前寻找字母机关。');
  }
}
function combat(action){
  if(!started||dialog.open)return;
  ensureAudio();
  if(action==='guard'){guardUntil=lastTime+1.25;audio.sound('magic');return;}
  if(action==='dodge'){
    dodgeUntil=lastTime+.62;
    for(let i=0;i<7;i++)move(Math.sin(player.facing)*.36,Math.cos(player.facing)*.36);
    burst(0xc3eaff);audio.sound('jump');return;
  }
  if(action==='speak')return ritual(activeTask??campaignEntry(),()=>{},true);
  if(lastTime<attackUntil)return;
  const target=actors.filter(a=>a.type==='enemy').sort((a,b)=>dist(a)-dist(b))[0];
  if(action==='magic'){
    const spell=equippedSpell();
    if(hero.mp<spell.cost){notify('魔法不足');return;}
    hero.mp-=spell.cost;audio.sound('magic');burst(spell.color);attackUntil=lastTime+.62;
    if(spell.heal){hero.hp=Math.min(100,hero.hp+spell.heal);save();return;}
    if(target&&dist(target)<=6&&spell.slow&&!target.shield)target.slowUntil=lastTime+spell.slow;
  }else{audio.sound('hit');burst(0xffc185);attackUntil=lastTime+.37;}
  if(!target||dist(target)>(action==='magic'?6:2.55))return;
  if(target.shield){notify('护盾抵消伤害。靠近按 E 破解。');return;}
  target.flash=lastTime+.18;target.hp-=action==='magic'?equippedSpell().damage+2*hero.gear:15+4*hero.gear+level();
  if(target.hp>0){notify(target.name+' · '+target.hp+' / '+target.max);return;}
  actors=actors.filter(a=>a!==target);hero.defeated++;reward(target.boss?65:16,target.boss?45:12);burst(0xffe68b);
  if(target.boss){
    if(!hero.completed.includes(hero.chapter))hero.completed.push(hero.chapter);
    hero.unlocked=Math.max(hero.unlocked,Math.min(hero.chapter+1,pack.zones.length-1));
    setStage(5);
    open('语言归来',node('p',zone.reveal),row(button('继续探索',()=>dialog.close()),button('词汇复习',()=>panel('词库'))));
    play('The words are free again.','词语重获自由。');
  }else notify('裂隙蠕虫已被击败');
}
function move(dx,dz){
  if(engine.move(player.x+dx,player.z))player.x+=dx;
  if(engine.move(player.x,player.z+dz))player.z+=dz;
}
function jump(){if(player.vy===0&&Math.abs(player.y-engine.height(player.x,player.z))<.05){player.vy=6;audio.sound('jump');}}
function frame(ms){
  const t=ms/1000,dt=Math.min(.05,lastTime?t-lastTime:0);lastTime=t;
  if(engine){
    if(started&&!dialog.open){
      const sx=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'))+joystick[0];
      const sz=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'))-joystick[1];
      const length=Math.hypot(sx,sz),run=keys.has('shift');
      player.speed=length>.08?(run?8.9:5.5):0;
      if(player.speed){
        const speed=player.speed*dt/Math.max(1,length),dx=Math.cos(yaw)*sx-Math.sin(yaw)*sz,dz=Math.sin(yaw)*sx+Math.cos(yaw)*sz;
        move(dx*speed,dz*speed);player.facing=Math.atan2(dx,dz);
        if(t>lastStep){audio.sound('step');lastStep=t+(run?.23:.34);}
      }
      const height=engine.height(player.x,player.z);
      player.vy-=15*dt;player.y+=player.vy*dt;if(player.y<=height){player.y=height;player.vy=0;}
      player.pose=t<attackUntil?'attack':'';
      hero.mp=Math.min(100,hero.mp+dt*2.4);
      for(const a of actors){
        if(a.type!=='enemy'||a.shield||dist(a)>8)continue;
        const distance=dist(a);
        if(distance>1.48){
          const walk=(a.boss?2.1:1.65)*dt*(t<(a.slowUntil??0)?.33:1);const x=a.x+(player.x-a.x)*walk/distance,z=a.z+(player.z-a.z)*walk/distance;
          if(engine.move(x,z)){a.x=x;a.z=z;}
        }else if(t>a.cooldown){
          a.cooldown=t+1.35;
          if(t>dodgeUntil){hero.hp=Math.max(0,hero.hp-(t<guardUntil?2:Math.max(3,(a.boss?18:9)-hero.gear*2)));audio.sound('hurt');}
          if(!hero.hp){
            player.x=0;player.z=-5;player.y=0;hero.hp=100;hero.mp=100;hero.gold=Math.max(0,hero.gold-8);save();notify('Luna 将你带回营地。掉落了 8 金币。');
          }
        }
      }
      near=actors.filter(a=>dist(a)<(a.type==='enemy'?2.65:2.35)).sort((a,b)=>dist(a)-dist(b))[0];
      $('interact').hidden=!near;
      if(near)$('interact').textContent='E · '+(near.type==='item'&&hero.stage===1&&!['cache','dispatch'].includes(near.id)?'检查物品':near.name);
      const goal=actors.filter(a=>hero.stage===0?a.id==='guide':hero.stage===1?a.type==='item'&&!['cache','dispatch'].includes(a.id):hero.stage===2?a.id==='rune':hero.stage===3?a.id==='altar':hero.stage===4?a.id==='boss':a.id==='portal').sort((a,b)=>dist(a)-dist(b))[0];
      const bearing=goal?Math.atan2(goal.x-player.x,goal.z-player.z)-player.facing:0;
      $('distance').textContent=(goal?['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(bearing/(Math.PI/4))+16)%8]+' '+Math.ceil(dist(goal))+' m':'')+(hero.settings.fps&&dt?' · '+Math.round(1/dt)+' FPS':'');
      if(t-lastRender>.15){updateHud();lastRender=t;}
    }
    if(started)audio.tick(t,hero.chapter,actors.some(a=>a.type==='enemy'&&dist(a)<7));
    engine.render({player,actors,yaw,pitch,distance:hero.settings.distance,quality:hero.settings.quality,weather:hero.settings.weather,palette:colors[hero.robe]??colors[0],guarding:t<guardUntil,effect},t);
  }
  requestAnimationFrame(frame);
}


function training(method,entry){
  activeTask=entry;
  if(method==='speak')return ritual(entry,()=>{},true);
  if(method==='spell')return spelling(entry,()=>notify('拼写完成'));
  const [title,target,prompt]=({
    listen:['听写',entry.word,'听语音，输入听到的单词。'],
    visual:['场景联想',entry.word,'根据物品线索输入英文。'+entry.meaning],
    combine:['搭配合成',entry.collocation,'组合完整的英语搭配。'+entry.collocationZh],
    sentence:['例句填空',entry.example,'听完整例句后尝试复原。'+entry.exampleZh],
    context:['语境理解',entry.meaning,'按例句语境输入这条记录的中文词义。'+entry.example]
  })[method];
  if(!target)return notify('这条记录没有可用的搭配或例句。');
  const feedback=node('p',prompt);
  const candidates=method==='combine'?[...target.split(/\s+/).reverse(),...selectedEntries().filter(e=>e.id!==entry.id).slice(0,2).map(e=>e.word)]:[];
  let composed=[];
  const check=text=>{
    const right=matchText(target,text).complete;
    learn(entry,method,Number(right));audio.sound(right?'ok':'bad');
    feedback.textContent=right?'完成 · '+entry.word:'再试一次 · '+prompt;
    if(right)reviewPlayback(entry);
  };
  const tokens=candidates.map(word=>button(word,()=>{composed.push(word);feedback.textContent=composed.join(' ');}));
  open(title,feedback,row(button('播放',()=>play(method==='listen'?entry.word:entry.example,method==='listen'?'':entry.exampleZh)),...tokens),...(tokens.length?[row(button('提交搭配',()=>check(composed.join(' '))),button('重置搭配',()=>{composed=[];feedback.textContent=prompt;}))]:[]),formInput('输入答案',check),row(button('返回词库',()=>panel('词库'))));
}
function download(name,data){
  const a=node('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function makeOption(label,options,selected,onchange){
  const el=node('label',label+' '),select=node('select');
  for(const [value,text] of options){const option=node('option',text);option.value=value;select.append(option);}
  select.value=selected;select.onchange=()=>onchange(select.value);el.append(select);return el;
}
function updateSetting(key,value){hero.settings[key]=value;audio.update(hero.settings);caption(...subtitles);save();}
function settingsPanel(){
  const select=(name,key,choices)=>makeOption(name,choices,hero.settings[key],v=>updateSetting(key,v));
  const slider=(name,key,min,max,step)=>{
    const label=node('label',name+' '),input=node('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=hero.settings[key];input.oninput=()=>updateSetting(key,Number(input.value));label.append(input);return label;
  };
  const input=node('input');input.type='file';input.accept='.json';input.setAttribute('aria-label','导入存档');
  input.onchange=async()=>{
    try{
      const data=JSON.parse(await input.files[0].text());
      if(data.version!==1||!data.hero||!Array.isArray(data.hero.entries)||!Array.isArray(data.hero.location)||data.hero.location.length!==2||!data.hero.location.every(Number.isFinite))throw Error('存档格式无效');
      const h=data.hero;
      const values=['xp','gold','hp','mp','chapter','stage','unlocked','gear','robe','defeated'];
      if(values.some(key=>typeof h[key]!=='number'||!Number.isFinite(h[key])||h[key]<0)||h.chapter>=pack.zones.length||!Number.isInteger(h.chapter)||!Number.isInteger(h.stage)||h.stage>5||!Array.isArray(h.completed)||!Array.isArray(h.treasure)||!h.records||!h.items)throw Error('存档状态无效');
      const newSlot=[1,2,3].map(String).find(s=>!saves.slots[s]);
      if(!newSlot)throw Error('没有空存档槽。');
      saves.slots[newSlot]={...base(),...h,entries:h.entries.length?validateRows(h.entries):[],settings:{...defaults,...h.settings}};
      start(newSlot);notify('存档已导入。');
    }catch(e){notify(e.message);}
  };
  open('设置与存档',select('口音','accent',[['en-US','美式'],['en-GB','英式']]),select('字幕','sub',[['both','中英'],['en','英文'],['zh','中文'],['off','隐藏']]),
    slider('语速','rate',.5,1.5,.05),slider('语音音量','voice',0,1,.05),slider('音乐音量','music',0,1,.05),slider('音效音量','fx',0,1,.05),slider('镜头距离','distance',3.8,12,.2),
    select('画质','quality',[['low','低'],['medium','中'],['high','高']]),select('天气','weather',[['day','晴天'],['night','夜晚'],['rain','雨'],['snow','雪']]),
    row(button('切换 FPS',()=>{updateSetting('fps',!hero.settings.fps);notify(hero.settings.fps?'FPS 已开启':'FPS 已关闭');}),button('麦克风测试',()=>ritual(campaignEntry(),()=>{},true)),button('暂停朗读',speech.pause),button('继续朗读',speech.resume),button('重播字幕',()=>play(...subtitles))),
    formInput('复习间隔（天）：0,1,3,7,14,30',value=>{const days=value.split(',').map(Number);if(days.length<2||days[0]!==0||days.some((day,i)=>!Number.isInteger(day)||day<0||(i&&day<=days[i-1])))return notify('请输入从 0 开始的递增整数');updateSetting('intervals',days);notify('复习间隔已更新');}),
    row(button('导出当前存档',()=>{save();download('wordquest-save.json',{version:1,hero});}),button('选择存档',welcome)),node('p','导入存档会占用一个空存档槽。'),input);
}
function vocabularyPanel(){
  const entries=selectedEntries(),search=node('input'),list=node('div'),file=node('input'),status=node('p');
  search.placeholder='搜索英语、释义或词性';search.setAttribute('aria-label','搜索词汇');
  file.type='file';file.accept='.xlsx,.csv,.json';file.setAttribute('aria-label','导入词库');
  const records=hero.records;
  status.textContent=(hero.entries.length?'玩家词库':'内置演示词库')+' · '+entries.length+' 条 · '+entries.filter(e=>records[e.id]?.due<=Date.now()).length+' 条到期 · '+entries.filter(e=>records[e.id]?.wrong>0).length+' 条曾答错';
  function show(){
    const q=search.value.trim().toLowerCase();
    list.replaceChildren();
    const matches=entries.filter(e=>[e.word,e.meaning,e.pos].some(x=>x.toLowerCase().includes(q)));
    for(const e of matches){
      const details=node('details'),summary=node('summary',e.word+' '+e.pos+' · '+e.meaning),r=records[e.id];details.className='entry';
      details.append(summary,node('p',[e.uk?'UK '+e.uk:'',e.us?'US '+e.us:''].filter(Boolean).join('　')),node('p',e.collocation+' '+e.collocationZh),node('p',e.example),node('p',e.exampleZh),node('p',r?'掌握度 '+Math.round(r.mastery*100)+'% · 正确 '+r.correct+' · 错误 '+r.wrong+' · 下次 '+new Date(r.due).toLocaleDateString():'尚未练习'),
        row(button('连续朗读',()=>reviewPlayback(e)),...methods.map((m,i)=>button(['听写','视觉联想','朗读','拼写','合成','例句','语境'][i],()=>training(m,e)))));
      list.append(details);
    }
    if(!matches.length)list.append(node('p','没有匹配的词条。'));
  }
  search.oninput=show;
  file.onchange=async()=>{
    if(!file.files[0])return;
    try{
      const data=await readVocabulary(file.files[0]);
      const merged=new Map([...hero.entries,...data.entries].map(e=>[e.id,e]));
      hero.entries=[...merged.values()];hero.notes.push(...data.notes);save();vocabularyPanel();notify('读入 '+data.entries.length+' 条原始记录');
    }catch(error){status.textContent=error.message;}
  };
  const notes=node('details');notes.append(node('summary','工作簿说明'));
  for(const note of hero.notes.length?hero.notes:starter.notes)notes.append(node('p',String(note.name)),node('p',Array.isArray(note.rows)?note.rows.map(r=>r.join('　')).join('\n'):''));
  open('词汇图鉴',status,file,row(search,button('开始今日复习',()=>{const e=pickEntry(entries,records);const least=methods.slice().sort((a,b)=>(records[e.id]?.skills[a]?.correct??0)-(records[e.id]?.skills[b]?.correct??0))[0];training(least,e);}),button('错题训练',()=>{const e=entries.filter(e=>records[e.id]?.wrong).sort((a,b)=>records[b.id].wrong-records[a.id].wrong)[0];if(e)training('spell',e);else notify('当前没有错题');})),notes,list);
  show();
}
function panel(name){
  if(name==='词库')return vocabularyPanel();
  if(name==='设置')return settingsPanel();
  if(name==='地图'){
    open('Lexoria 世界地图',...pack.zones.map((z,i)=>{const b=button(z.name,()=>{if(i!==hero.chapter){setChapter(i,true);save();}dialog.close();});b.disabled=i>hero.unlocked;return row(b,node('span',i===hero.chapter?'当前地区':hero.completed.includes(i)?'已恢复语言':''));}));return;
  }
  if(name==='背包'){
    open('背包与成长',node('p','Lv. '+level()+' · 攻击 '+(15+level()+4*hero.gear)+' · 护甲 '+hero.gear+' · 金币 '+hero.gold),
      node('p','治疗药水 '+hero.items.potion+' · 提示卷轴 '+hero.items.scroll+' · 语言水晶 '+hero.items.crystal),
      row(button('喝药水',()=>{if(hero.items.potion){hero.items.potion--;hero.hp=Math.min(100,hero.hp+55);save();panel(name);}}),button('用卷轴看线索',()=>{if(hero.items.scroll){hero.items.scroll--;save();notify(hero.stage===1?'目标：'+targetEntry(zone.kind==='volcano'?'bulb':zone.words[0]).meaning:'沿小地图中的彩色标记前进。');}})),
      row(button('Mia · 强化装备 35 金币',()=>{if(hero.gold>=35){hero.gold-=35;hero.gear++;save();panel(name);}else notify('金币不足');}),button('切换法袍',()=>{hero.robe=(hero.robe+1)%colors.length;save();panel(name);}),button('研习魔法',spellPanel)),
      node('p','当前魔法：'+equippedSpell().name+'。装备强化提高攻击与减伤。'));return;
  }
  open('冒险日志',node('p',zone.name+' · '+$('quest').textContent),node('p',$('objective').textContent),node('p','已恢复地区 '+hero.completed.length+' · 击败敌人 '+hero.defeated+' · 掌握记录 '+Object.keys(hero.records).length),node('p','WASD 或方向键移动 · 拖动旋转 · 滚轮缩放 · Space 跳跃 · Shift 奔跑 · E 互动 · F 重听 · 1–4 战斗'));
}
function spellPanel(){
  hero.spells??=['spark'];
  const actions=Object.entries(spells).map(([id,spell])=>{
    const known=hero.spells.includes(id),equipped=(hero.spell??'spark')===id;
    const buy=button(equipped?'已装备':known?'装备':'研习 '+spell.price+' 金币',()=>{
      if(!known){
        if(level()<2)return notify('达到 Lv. 2 后解锁研习');
        if(hero.gold<spell.price)return notify('金币不足');
        hero.gold-=spell.price;hero.spells.push(id);
      }
      hero.spell=id;save();updateHud();spellPanel();
    });
    buy.disabled=equipped;
    return row(node('span',spell.name+' · '+spell.cost+' 魔力 · '+(spell.heal?'回复 '+spell.heal:'伤害 '+spell.damage+(spell.slow?'，减速':''))),buy);
  });
  open('魔法研习',...actions,row(button('返回背包',()=>panel('背包'))));
}
function start(chosen,name){
  slot=String(chosen);hero=saves.slots[slot]??base();
  hero.settings={...defaults,...hero.settings};
  if(name)hero.name=name.trim().slice(0,20)||'旅者';
  if(!hero.entries.length&&bundled){hero.entries=bundled.entries;hero.notes=bundled.notes;}
  ensureAudio();setChapter(hero.chapter);started=true;dialog.close();save();
  notify('WASD 移动 · 拖动转动镜头 · E 交谈');
}
function welcome(){
  if(started)save();
  started=false;
  const title=node('h1','WordQuest 3D'),name=node('input');name.placeholder='旅者的名字';name.maxLength=20;
  const choices=[1,2,3].map(s=>button(saves.slots[s]?'继续 · '+saves.slots[s].name+' / '+s:'新建旅者 · '+s,()=>start(s,saves.slots[s]?undefined:name.value)));
  choices[0].className='accent';
  open('失落的语言王国',title,node('p','The Lost Kingdom of Words'),node('p','语言之塔沉默了。跟随 Luna 穿过火山岛，用听到的词语找回王国失落的声音。'),name,row(...choices),node('p','键盘与触摸均可游玩。音频在你开始游戏后开启。'));
}
$('interact').onclick=()=>useActor(near);
$('jump').onclick=()=>{if(started&&!dialog.open)jump();};
document.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>combat(b.dataset.act));
document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>{if(started)panel(b.dataset.panel);});
window.addEventListener('keydown',e=>{
  if(!started||dialog.open)return;
  const key=e.key.toLowerCase();
  if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(key))e.preventDefault();
  keys.add(key);
  if(e.repeat)return;
  if(key===' ')jump();
  if(key==='e')useActor(near);
  if(key==='f'&&hero.stage===1)listenOrder();
  if(key==='m')panel('地图');
  if(key==='i')panel('背包');
  if(key==='j')panel('日志');
  if(key==='escape')panel('设置');
  if(key==='r')combat('speak');
  if(['1','2','3','4'].includes(key))combat(['attack','guard','dodge','magic'][Number(key)-1]);
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>{keys.clear();joystick=[0,0];});
canvas.onpointerdown=e=>{if(started){drag={x:e.clientX,y:e.clientY,travel:0};canvas.setPointerCapture(e.pointerId);}};
canvas.onpointermove=e=>{
  if(!drag)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  drag.travel+=Math.abs(dx)+Math.abs(dy);yaw-=dx*.009;pitch=limit(pitch+dy*.007,.12,.89);drag.x=e.clientX;drag.y=e.clientY;
};
canvas.onpointerup=()=>{if(drag?.travel<7)useActor(near);drag=null;};
canvas.onpointercancel=()=>{drag=null;};
canvas.addEventListener('wheel',e=>{if(started){e.preventDefault();hero.settings.distance=limit(hero.settings.distance+e.deltaY*.007,3.8,12);}},{passive:false});
const stick=$('stick');
function touchMove(e){
  const rect=stick.getBoundingClientRect();
  joystick=[limit((e.clientX-rect.left-rect.width/2)/32,-1,1),limit((e.clientY-rect.top-rect.height/2)/32,-1,1)];
  stick.firstElementChild.style.transform='translate('+joystick[0]*23+'px,'+joystick[1]*23+'px)';
}
stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);touchMove(e);};
stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))touchMove(e);};
stick.onpointerup=stick.onpointercancel=()=>{joystick=[0,0];stick.firstElementChild.style.transform='';};
dialog.addEventListener('close',()=>{speech.cancelRecognition();if(!started)welcome();});
window.addEventListener('pagehide',()=>{if(started)save();});
setInterval(()=>{if(started)save();},3000);
let bundled;
async function boot(){
  try{
    const [campaign,raw]=await Promise.all(['campaign.json','starter.json'].map(file=>fetch(file).then(r=>r.json())));
    pack=validateCampaign(campaign);starter={...raw,entries:validateRows(raw.entries)};
    const filename='英语单词_英美音标_释义_固定搭配_例句_第十七组';
    for(const suffix of ['(2).xlsx','(1).xlsx']){
      const name=filename+suffix;
      try{
        const response=await fetch(encodeURIComponent(name));
        if(response.ok){bundled=await readVocabulary(new File([await response.blob()],name));break;}
      }catch(e){notify('默认 Excel 无法读取，可从词库手动导入：'+e.message);}
    }
    hero=saves.slots[slot]??base();hero.settings={...defaults,...hero.settings};setChapter(hero.chapter);
    welcome();requestAnimationFrame(frame);
    if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }catch(e){open('无法启动',node('p',e.message));console.error(e);}
}
void boot();
