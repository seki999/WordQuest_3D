import {createServer} from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import {resolve, sep, extname} from 'node:path';
import {spawn} from 'node:child_process';
const root = resolve(process.argv.includes('--dist') ? 'dist' : '.');
const port=Number(process.env.WORDQUEST_PORT||4173);
const address='http://127.0.0.1:'+port+'/';
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
createServer(async (request,response)=>{
  try{
    const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    const file=resolve(root,'.'+pathname+(pathname.endsWith('/')?'index.html':''));
    if(!file.startsWith(root+sep)||!mime[extname(file)]||!(await stat(file)).isFile()) throw Error();
    response.writeHead(200,{'Content-Type':mime[extname(file)],'X-Content-Type-Options':'nosniff'});
    response.end(await readFile(file));
  }catch{response.writeHead(404);response.end('Not found');}
}).listen(port,'127.0.0.1',()=>{
  console.log('WordQuest 3D · '+address);
  if(process.platform==='win32'&&process.argv.includes('--open')){
    const browser=spawn('explorer.exe',[address],{stdio:'ignore',windowsHide:true});
    browser.on('error',()=>console.log('请在浏览器中打开 '+address));
    browser.unref();
  }
});
