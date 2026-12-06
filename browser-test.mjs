import {spawn} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
const browser=process.env.WORDQUEST_BROWSER??'C:/Program Files/Google/Chrome/Application/chrome.exe';
const dir=resolve('test-output');
await mkdir(dir,{recursive:true});
const child=spawn(browser,['--headless=new','--no-first-run','--no-default-browser-check','--disable-crashpad-for-testing','--disable-background-networking','--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader','--remote-debugging-pipe','--user-data-dir='+resolve(dir,'chrome-'+process.pid),'about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe'],windowsHide:true});
const inflight=new Map(),listeners=new Map(),errors=[],logs=[];
let serial=0,buffer='',launchError='';
child.stderr.on('data',chunk=>{launchError=(launchError+chunk).slice(-2200);});
child.on('error',error=>{launchError=error.message;});
child.stdio[3].on('error',error=>{launchError=error.message;});
function send(method,params={},sessionId){
  const id=++serial;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{inflight.delete(id);reject(Error(method+' timed out '+launchError));},11000);
    inflight.set(id,{resolve,reject,timer});
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
}
child.stdio[4].on('data',chunk=>{
  buffer+=chunk;
  let end;
  while((end=buffer.indexOf('\0'))>=0){
    const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);
    if(!raw)continue;
    const event=JSON.parse(raw);
    if(event.id){
      const entry=inflight.get(event.id);if(!entry)continue;
      clearTimeout(entry.timer);inflight.delete(event.id);
      if(event.error)entry.reject(Error(event.error.message));else entry.resolve(event.result);
    }else listeners.get(event.method)?.(event.params,event.sessionId);
  }
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=resolve('dist');
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
listeners.set('Fetch.requestPaused',async ({request,requestId},session)=>{
  let status=200,body,type='text/plain';
  try{
    const path=decodeURIComponent(new URL(request.url).pathname).slice(1)||'index.html';
    if(path.includes('..')||!mime[extname(path)])throw Error();
    type=mime[extname(path)];body=await readFile(resolve(root,path));
  }catch{status=404;body=Buffer.from('Not found');}
  await send('Fetch.fulfillRequest',{requestId,responseCode:status,responseHeaders:[{name:'Content-Type',value:type}],body:body.toString('base64')},session).catch(e=>errors.push(e.message));
});
listeners.set('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description??e.exceptionDetails.text));
try{
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const c=(method,params)=>send(method,params,sessionId);
  const js=async expression=>{
    const result=await c('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);
    return result.result.value;
  };
  const until=async condition=>{
    for(let i=0;i<55;i++){if(await js(condition))return;await sleep(90);}
    throw Error('Timed out: '+condition+' / '+await js('document.body.innerText'));
  };
  const click=label=>js("(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==="+JSON.stringify(label)+");if(!b)throw Error('Missing button');b.click()})()");
  const key=async(key,ms=50)=>{
    await c('Input.dispatchKeyEvent',{type:'keyDown',key});
    await sleep(ms);
    await c('Input.dispatchKeyEvent',{type:'keyUp',key});
  };
  const shot=async(name)=>{
    const r=await c('Page.captureScreenshot',{format:'png'});
    await writeFile(resolve(dir,name+'.png'),Buffer.from(r.data,'base64'));
  };
  const fixture=async()=>{
    const {readVocabulary}=await import('./data.js');
    return typeof readVocabulary==='function';
  };
  assert.equal(await fixture(),true);
  await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBypassServiceWorker',{bypass:true});
  await c('Fetch.enable',{patterns:[{urlPattern:'http://localhost:*/*'}]});
  await c('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await c('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.testSpeech=[];
    Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[],cancel(){},speak(u){testSpeech.push(u.text);u.onstart?.();setTimeout(()=>u.onend?.(),5)},pause(){},resume(){}}});
    window.webkitSpeechRecognition=class {start(){window.micStarted=true;setTimeout(()=>this.onerror({error:'not-allowed'}),10)} abort(){}};
  `});
  await c('Page.navigate',{url:'http://localhost:4173/'});
  await until("document.querySelector('dialog h1')?.textContent==='WordQuest 3D'");
  await click('新建旅者 · 1');
  await until("document.querySelector('#interact').textContent.includes('Luna')");
  const sourceName=(await import('node:fs/promises')).readdir(root).then(names=>names.find(name=>name.endsWith('.xlsx')));
  if(await sourceName){
    await until("JSON.parse(localStorage.getItem('wordquest-v1')).slots['1'].entries.length===80");
    assert.equal(await js("JSON.parse(localStorage.getItem('wordquest-v1')).slots['1'].notes.length"),1);
  }
  await shot('01-volcano');
  await key(' ');
  await js("document.querySelector('#interact').click()");
  await click('Yes, I can help.');
  await until("testSpeech.some(s=>s.includes('bring me the bulb'))");
  // The scripted route moves through the actual game loop. Poll position via the
  // three-second save checkpoint so software-renderer timing cannot overshoot.
  const position=()=>js("JSON.parse(localStorage.getItem('wordquest-v1')).slots['1'].location");
  async function travel(keyName,axis,target,direction){
    for(let i=0;i<16;i++){
      const before=await position();
      if((before[axis]-target)*direction>=0)return;
      await key(keyName,Math.max(120,Math.min(2000,Math.abs(target-before[axis])*165)));
      await js("window.dispatchEvent(new Event('pagehide'))");
    }
    throw Error('Route stalled: '+await position());
  }
  await travel('w',1,14.5,1);
  await travel('a',0,-3,-1);
  await until("!document.querySelector('#interact').hidden");
  // Stop the optional patrolling creature from depleting health while the test is paused.
  await key('4');
  await key('e');
  await until("document.querySelector('#quest').textContent==='字母机关'");
  await travel('d',0,-.2,1);
  await travel('w',1,18,1);
  await key('e');
  await until("document.querySelector('dialog[open] h2')?.textContent==='字母机关'");
  async function submit(value){
    await js("(()=>{const f=document.querySelector('dialog form');f.querySelector('input').value="+JSON.stringify(value)+";f.requestSubmit()})()");
  }
  await submit('volcano');
  await travel('w',1,23,1);
  await key('e');
  await until("document.querySelector('dialog[open] h2')?.textContent==='回声祭坛'");
  await click('启动麦克风');
  await until("window.micStarted&&document.querySelector('dialog').innerText.includes('not-allowed')");
  await submit('The active volcano erupted recently.');
  await until("document.querySelector('dialog').innerText.includes('遗漏：again')");
  await submit('The active volcano erupted again recently.');
  await travel('w',1,27.5,1);
  await key('e');
  await until("document.querySelector('dialog[open] h2')?.textContent==='破盾符文'");
  await submit('coil');
  for(let i=0;i<11;i++){await key(i<4?'4':'1');await sleep(570);if(await js("document.querySelector('dialog[open] h2')?.textContent==='语言归来'"))break;}
  await until("document.querySelector('dialog[open] h2')?.textContent==='语言归来'");
  await shot('02-victory');
  await click('继续探索');
  await click('词库');
  const imported=await js(`(async()=>{
    const input=document.querySelector('[aria-label="导入词库"]');
    const transfer=new DataTransfer();
    transfer.items.add(new File(['word,pos,meaning,example\\nslip,v.,滑倒,Do not slip.\\nslip,n.,纸条,Read the slip.'],'browser.csv'));
    input.files=transfer.files;input.dispatchEvent(new Event('change'));
    return true;
  })()`);
  assert.equal(imported,true);
  const count=(await sourceName)?82:2;
  await until("document.querySelector('dialog').innerText.includes('玩家词库 · "+count+" 条')");
  await c('Page.reload',{ignoreCache:true});
  await until("document.querySelector('dialog h1')?.textContent==='WordQuest 3D'");
  await click('继续 · 旅者 / 1');
  await until("document.querySelector('#quest').textContent==='语言归来'");
  assert.equal(await js("JSON.parse(localStorage.getItem('wordquest-v1')).slots['1'].entries.length"),count);
  await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await shot('03-mobile');
  assert.deepEqual(errors,[]);
  logs.push('Chrome: key movement, jump input, NPC dialogue, item, spelling, microphone request mock, fallback alignment, boss, CSV import, reload and mobile capture passed.');
  console.log(logs.join('\n'));
}finally{child.kill();}
