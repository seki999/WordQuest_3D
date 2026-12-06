import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {matchText} from './speech.js';
import {validateRows,readVocabulary,parseCSV,record,pickEntry,validateCampaign,methods} from './data.js';

test('speech alignment exposes missing, extra, changed and reordered words',()=>{
  const target='The active volcano erupted again recently.';
  const a=matchText(target,'The active volcano erupted recently.');
  assert.deepEqual(a.missing,['again']);assert.equal(a.correct.length,5);assert.equal(a.complete,false);
  assert.deepEqual(matchText('volcano now','volcano right now').extra,['right']);
  assert.deepEqual(matchText('a bulb','a coil').changed,[{expected:'bulb',actual:'coil'}]);
  assert.ok(matchText('a blue ribbon','a ribbon blue').score<1);
  assert.equal(matchText('DON’T slip!','don\'t slip').complete,true);
});
test('CSV preserves commas, newlines and bilingual fields',async()=>{
  const header='单词,词性,英式 IPA,汉语意思,英语翻译';
  const csv=header+'\r\nslip,v.,/slɪp/,滑倒,"Go carefully,\nplease."\r\nslip,n.,/slɪp/,纸条,Here is the slip.';
  const {entries}=await readVocabulary(new File([csv],'words.csv'));
  assert.equal(entries.length,2);assert.notEqual(entries[0].id,entries[1].id);
  assert.equal(entries[0].example,'Go carefully,\nplease.');
  assert.throws(()=>parseCSV('word,"bad'));
});
test('identity separates meaning and part of speech',()=>{
  const rows=validateRows([{word:'leap',pos:'v.',meaning:'跳跃'},{word:'leap',pos:'n.',meaning:'跳跃'},{word:'leap',pos:'v.',meaning:'骤变'}]);
  assert.equal(new Set(rows.map(r=>r.id)).size,3);
});
test('review considers skill breadth, wrong answers and adjustable dates',()=>{
  const now=1000;
  let r=record(null,'listen',1,now);assert.equal(r.due,now);assert.ok(r.mastery<.1);
  for(const m of methods)for(let i=0;i<2;i++)r=record(r,m,1,now,[0,2,4]);
  assert.equal(r.mastery,1);assert.equal(r.due,now+4*86400000);
  const wrong=record(null,'spell',0,now);
  const entries=validateRows([{word:'a',meaning:'甲'},{word:'b',meaning:'乙'}]);
  assert.equal(pickEntry(entries,{[entries[1].id]:wrong}),entries[1]);
});
test('campaign and demonstration entries pass data validation',async()=>{
  const pack=validateCampaign(JSON.parse(await readFile('campaign.json','utf8')));
  const entries=validateRows(JSON.parse(await readFile('starter.json','utf8')).entries);
  assert.equal(pack.zones.length,6);
  for(const zone of pack.zones)for(const word of zone.words)assert.ok(entries.some(e=>e.word===word),word);
});

test('scene construction, navigation geometry and render buffers remain finite',async()=>{
  const {world}=await import('./world.js');
  const pack=JSON.parse(await readFile('campaign.json','utf8'));
  const uploads=[];
  const gl={
    VERTEX_SHADER:1,FRAGMENT_SHADER:2,COMPILE_STATUS:3,LINK_STATUS:4,
    getShaderParameter:()=>true,getProgramParameter:()=>true,getAttribLocation:()=>1,
    bufferData(_buffer,data){uploads.push(data);},
  };
  for(const name of ['createProgram','createShader','shaderSource','compileShader','attachShader','linkProgram','useProgram','enable','getUniformLocation','createBuffer','bindBuffer','viewport','clearColor','clear','uniformMatrix4fv','uniform1f','uniform3fv','enableVertexAttribArray','vertexAttribPointer','drawArrays','deleteBuffer','deleteProgram'])gl[name]=()=>0;
  const ctx={clearRect(){},fillRect(){},beginPath(){},arc(){},fill(){}};
  const canvas={getContext:()=>gl,clientWidth:1280,clientHeight:800};
  const map={getContext:()=>ctx};
  globalThis.devicePixelRatio=1;
  for(const zone of pack.zones){
    const engine=world(canvas,map,zone);
    assert.ok(engine.move(0,10.5),'bridge should be passable');
    assert.ok(!engine.move(4,10.5),'river should block passage');
    assert.ok(!engine.move(40,24),'world edge should block passage');
    engine.render({player:{x:0,y:0,z:-5,facing:0,speed:0},actors:[{x:0,z:29,type:'enemy',boss:true,shield:true}],yaw:0,pitch:.42,distance:7,quality:'medium',weather:'day',palette:[0x3157a6,0xf4bf6a,0xf2bc89]},1);
    for(const data of uploads.splice(0))assert.ok(data.length>100&&data.every(Number.isFinite));
    engine.dispose();
  }
});
