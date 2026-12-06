import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile,readdir} from 'node:fs/promises';
import {parseWorkbook,fields} from './data.js';

// Windows .NET supplies only the DOM adapter. ZIP decoding, sheet mapping,
// cell extraction, validation and vocabulary parsing use the production code.
function parseXml(source){
  const adapter=`
    [Console]::InputEncoding=[Text.Encoding]::UTF8
    [Console]::OutputEncoding=[Text.Encoding]::UTF8
    $doc=[xml][Console]::In.ReadToEnd()
    function Convert-Node($n){
      $attributes=@{}
      if ($n.Attributes) { foreach($attr in $n.Attributes){ $attributes[$attr.Name]=$attr.Value } }
      $children=@(foreach($child in $n.ChildNodes){ if ($child.NodeType -eq 'Element') { Convert-Node $child } })
      @{tag=$n.LocalName; text=$n.InnerText; attrs=$attributes; children=$children}
    }
    Convert-Node $doc.DocumentElement | ConvertTo-Json -Depth 100 -Compress
  `;
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',adapter],{input:source,encoding:'utf8',maxBuffer:16*1024*1024});
  if(result.status!==0)throw Error(result.stderr||result.error?.message);
  const make=data=>({
    tag:data.tag,textContent:data.text,getAttribute:key=>data.attrs[key]??null,
    querySelector:()=>null,
    getElementsByTagNameNS(_,tag){
      return (data.children??[]).flatMap(child=>{
        const el=make(child);
        return [...(child.tag===tag?[el]:[]),...el.getElementsByTagNameNS('*',tag)];
      });
    }
  });
  return make({children:[JSON.parse(result.stdout)]});
}
test('provided workbook yields all vocabulary rows and its notes', {skip:process.platform!=='win32'},async()=>{
  const name=(await readdir('.')).find(file=>file.endsWith('(2).xlsx'));
  assert.ok(name,'Bundled source workbook missing');
  const bytes=await readFile(name);
  const {entries,notes}=await parseWorkbook(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),parseXml);
  assert.equal(entries.length,80);
  assert.equal(new Set(entries.map(e=>e.word)).size,50);
  assert.equal(new Set(entries.map(e=>e.id)).size,80);
  assert.equal(notes.length,1);
  assert.ok(notes[0].rows.flat().some(c=>c.includes('gaol')));
  assert.ok(notes[0].rows.flat().some(c=>c.includes('trousers')));
  assert.equal(entries[0].word,'volcano');
  assert.equal(entries[0].uk,'/vɒlˈkeɪnəʊ/');
  assert.equal(entries[0].us,'/vɑːlˈkeɪnoʊ/');
  assert.equal(entries[0].collocation,'active volcano');
  assert.equal(entries[0].example,'The active volcano erupted again recently.');
  for(const entry of entries)for(const key of fields)assert.ok(entry[key].trim(),entry.word+' missing '+key);
});
