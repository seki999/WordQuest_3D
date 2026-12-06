import {mkdir,copyFile,readdir} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
const files=['index.html','style.css','game.js','world.js','data.js','speech.js','campaign.json','manifest.json','sw.js','icon.svg','starter.json'];
files.push(...(await readdir('.')).filter(name=>name.endsWith('.xlsx')));
await Promise.all(files.map(file=>copyFile(file,'dist/'+file)));
console.log('dist/ ready');