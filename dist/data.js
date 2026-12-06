export const columns=['单词','词性','英式 IPA','美式 IPA','汉语意思','惯用法 / 固定搭配','搭配的汉语意思','汉语例句','英语翻译'];
export const fields=['word','pos','uk','us','meaning','collocation','collocationZh','exampleZh','example'];
const headerKey=s=>String(s).normalize('NFKC').toLowerCase().replace(/[\s/／]/g,'');
export function validateRows(rows){
  if(!Array.isArray(rows)||!rows.length)throw Error('文件中没有词汇记录');
  return rows.map((input,index)=>{
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('第 '+(index+1)+' 条记录格式有误');
    const cells=new Map(Object.entries(input).map(([k,v])=>[headerKey(k),v]));
    const row=Object.fromEntries(fields.map((f,i)=>[f,String(cells.get(headerKey(f))??cells.get(headerKey(columns[i]))??'')]));
    if(!row.word.trim()||!row.meaning.trim())throw Error('第 '+(index+1)+' 条缺少单词或汉语意思');
    return {...row,id:JSON.stringify(fields.map(f=>row[f]))};
  });
}
export function parseCSV(text){
  const result=[];let row=[],cell='',quoted=false;
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'&&(quoted||!cell)){
      if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;
    }else if(!quoted&&c===','){row.push(cell);cell='';}
    else if(!quoted&&(c==='\n'||c==='\r')){
      if(c==='\r'&&text[i+1]==='\n')i++;
      row.push(cell);if(row.some(Boolean))result.push(row);row=[];cell='';
    }else cell+=c;
  }
  if(quoted)throw Error('CSV 中有未闭合的引号');
  row.push(cell);if(row.some(Boolean))result.push(row);
  return result;
}
function objects(rows){
  const header=rows.findIndex(row=>row.some(c=>['word','单词'].includes(headerKey(c))));
  if(header<0)throw Error('未找到“单词”或 word 表头');
  return rows.slice(header+1).filter(row=>row.some(value=>String(value??'').trim())).map(row=>Object.fromEntries(rows[header].map((name,i)=>[name,row[i]??''])));
}
async function zipParts(buffer,parseXml){
  const data=new Uint8Array(buffer),v=new DataView(buffer);
  let end=data.length-22;
  while(end>=Math.max(0,data.length-65557)&&v.getUint32(end,true)!==0x06054b50)end--;
  if(end<Math.max(0,data.length-65557))throw Error('无效的 XLSX 文件');
  let cursor=v.getUint32(end+16,true);
  const decoder=new TextDecoder(),entries=new Map();
  for(let n=0;n<v.getUint16(end+10,true);n++){
    if(v.getUint32(cursor,true)!==0x02014b50)throw Error('XLSX 中央目录损坏');
    const len=v.getUint16(cursor+28,true),file=decoder.decode(data.subarray(cursor+46,cursor+46+len));
    entries.set(file,{method:v.getUint16(cursor+10,true),size:v.getUint32(cursor+20,true),expanded:v.getUint32(cursor+24,true),offset:v.getUint32(cursor+42,true)});
    cursor+=46+len+v.getUint16(cursor+30,true)+v.getUint16(cursor+32,true);
  }
  return async file=>{
    const entry=entries.get(file);
    if(!entry)return null;
    const {method,size,expanded,offset}=entry;
    if(expanded>16*1024*1024||v.getUint32(offset,true)!==0x04034b50)throw Error('XLSX 工作表损坏或过大');
    const start=offset+30+v.getUint16(offset+26,true)+v.getUint16(offset+28,true),part=data.slice(start,start+size);
    if(method!==0&&method!==8)throw Error('不支持的 XLSX 压缩方式');
    const raw=method===0?part:await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    if(new Uint8Array(raw).byteLength!==expanded)throw Error('XLSX 解压长度不匹配');
    const doc=parseXml(decoder.decode(raw));
    if(doc.querySelector('parsererror'))throw Error('工作簿 XML 无法解析');
    return doc;
  };
}
const xml=(node,tag)=>Array.from(node?.getElementsByTagNameNS('*',tag)??[]);
const runs=node=>xml(node,'t').map(el=>el.textContent).join('');
export async function parseWorkbook(buffer,parseXml=source=>new DOMParser().parseFromString(source,'application/xml')){
  const part=await zipParts(buffer,parseXml);
  const sheets=xml(await part('xl/workbook.xml'),'sheet');
  const rels=new Map(xml(await part('xl/_rels/workbook.xml.rels'),'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
  const strings=xml(await part('xl/sharedStrings.xml'),'si').map(runs);
  const notes=[];let entries;
  for(const sheet of sheets){
    const name=sheet.getAttribute('name'),target=rels.get(sheet.getAttribute('r:id'));
    if(!target)continue;
    const path=new URL(target,'https://local.invalid/xl/').pathname.slice(1);
    const rows=xml(await part(path),'row').map(row=>{
      const values=[];
      for(const cell of xml(row,'c')){
        const letter=(cell.getAttribute('r')||'A').match(/^[A-Z]+/)?.[0]??'A';
        const column=[...letter].reduce((index,ch)=>index*26+ch.charCodeAt(0)-64,0)-1;
        const value=xml(cell,'v')[0]?.textContent??'';
        const type=cell.getAttribute('t');
        values[column]=type==='s'?(strings[Number(value)]??''):type==='inlineStr'?runs(cell):value;
      }
      return Array.from(values,value=>value??'');
    });
    if(name.toLowerCase()==='vocabulary'||name==='词汇')entries=validateRows(objects(rows));
    else notes.push({name,rows});
  }
  if(!entries)throw Error('XLSX 中没有 Vocabulary 工作表');
  return {entries,notes};
}
export async function readVocabulary(file){
  if(file.size>20*1024*1024)throw Error('词库文件超过 20 MB');
  const extension=file.name.toLowerCase().split('.').pop();
  if(extension==='xlsx')return parseWorkbook(await file.arrayBuffer());
  if(extension==='csv')return {entries:validateRows(objects(parseCSV(await file.text()))),notes:[]};
  if(extension==='json'){
    const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
    return {entries:validateRows(data.entries??data),notes:Array.isArray(data.notes)?data.notes:[]};
  }
  throw Error('请选择 XLSX、CSV 或 JSON');
}
export const methods=['listen','visual','speak','spell','combine','sentence','context'];
export const intervalDays=[0,1,3,7,14,30];
export function record(old,method,score,now=Date.now(),intervals=intervalDays){
  const current=old??{first:now,correct:0,wrong:0,skills:{},streak:0};
  const correct=score>=.8;
  const skill=current.skills[method]??{tries:0,correct:0,last:0};
  const skills={...current.skills,[method]:{tries:skill.tries+1,correct:skill.correct+Number(correct),last:score}};
  const mastery=methods.reduce((sum,m)=>sum+Math.min((skills[m]?.correct??0)/2,1),0)/methods.length;
  const streak=correct?current.streak+1:0;
  const index=Math.min(streak,Math.floor(mastery*intervals.length),intervals.length-1);
  return {...current,skills,mastery,last:now,correct:current.correct+Number(correct),wrong:current.wrong+Number(!correct),streak,due:now+intervals[index]*86400000};
}
export function pickEntry(entries,records,index=0){
  const ordered=entries.map((entry,i)=>({entry,i,r:records[entry.id]})).sort((a,b)=>{
    const priority=r=>!r?1:r.due>Date.now()?3:r.wrong>r.correct?0:2;
    return priority(a.r)-priority(b.r)||(a.r?.due??0)-(b.r?.due??0)||a.i-b.i;
  });
  return ordered[index%ordered.length]?.entry;
}
export function saveRead(){
  try{return JSON.parse(localStorage.getItem('wordquest-v1'))??{active:'1',slots:{}};}
  catch{return {active:'1',slots:{}};}
}
export function saveWrite(state){localStorage.setItem('wordquest-v1',JSON.stringify(state));}
export function validateCampaign(pack){
  if(pack?.version!==1||!Array.isArray(pack.zones)||!pack.zones.length)throw Error('内容包版本或地区结构无效');
  for(const zone of pack.zones){
    if(!zone.name||!zone.npc?.name||zone.npc.palette?.length!==3||zone.floor?.length<1||zone.leaf?.length!==3||!zone.story||!zone.reveal||!zone.enemy||!zone.words?.length)throw Error('地区缺少剧情、词汇、颜色或角色配置');
  }
  return pack;
}
