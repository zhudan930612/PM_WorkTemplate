// Windows 本机标注服务。每个工作区只有一个监护进程，不接收网页指令。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const {spawn} = require('node:child_process');
const {createHash} = require('node:crypto');
const {setTimeout: wait} = require('node:timers/promises');
const root = path.resolve(__dirname, '../..');
const id = createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0,16);
const pipe = '\\\\.\\pipe\\prototype-review-' + id;
const discover = require('./review-services.cjs');
const services = discover(root);
const log = path.join(process.env.LOCALAPPDATA || require('os').tmpdir(), 'prototype-review-'+id+'.log');
function record(item,msg) {
  try {
    if(fs.existsSync(log) && fs.statSync(log).size>131072) fs.truncateSync(log);
    fs.appendFileSync(log,new Date().toISOString()+' '+item.name+' '+msg+'\n');
  } catch {}
}
function check(item) {
  return new Promise(resolve=>{
    const req=http.get({host:'127.0.0.1',port:item.port,path:item.check,agent:false}, res=>{
      let data='';
      res.setEncoding('utf8');
      res.on('data',chunk=>{ if(data.length<8192)data+=chunk; });
      res.on('end',()=>resolve(res.statusCode===200 && data.includes(item.match)?'正常':'端口被占用或版本不匹配'));
      res.on('error',()=>resolve('响应中断'));
    });
    const timer=setTimeout(()=>req.destroy(),1800);
    req.on('close',()=>clearTimeout(timer));
    req.on('error',err=>resolve(err.code==='ECONNREFUSED'?'未启动':'无响应'));
  });
}
async function supervise(item) {
  let child, attempts=0, state;
  for(;;){
    let status=await check(item);
    if(item.alternate && status!=='正常'){
      const alternate=await check({...item,port:item.alternate});
      if(alternate==='正常'||(status!=='未启动' && alternate==='未启动')){
        [item.port,item.alternate]=[item.alternate,item.port];
        status=alternate;
      }
    }
    if(status!==state){record(item,status);state=status;}
    if(status==='正常')attempts=0;
    if(status==='未启动' && !child){
      attempts++;
      child=spawn(item.command || process.execPath,item.args,{
        cwd:item.cwd||root,windowsHide:true,stdio:'ignore'
      });
      child.once('error',err=>record(item,err.message));
      child.once('close',code=>{child=null;record(item,'退出 '+code);});
    }
    // 其他程序占用时不抢占端口，写入冲突及权限错误由原型自行处理。
    await wait(status==='正常'?4000:Math.min(30000,1500*2**Math.min(5,Math.max(0,attempts-1))));
  }
}
async function main(){
  if(!services.length)throw Error('没有找到已编译的原型。');
  if(process.argv.includes('--watch')){
    const lock=net.createServer(socket=>socket.end());
    lock.on('error',e=>{if(e.code!=='EADDRINUSE')throw e;});
    lock.listen(pipe,()=>{
      const running=new Set();
      function sync(){
        for(const item of discover(root)){
          if(running.has(item.port))continue;
          running.add(item.port);
          supervise(item);
        }
      }
      sync();
      if(discover.dynamic)setInterval(sync,5000);
    });
    return;
  }
  const start=process.argv.includes('--start');
  if(start){
    spawn(process.execPath,[__filename,'--watch'],{cwd:root,windowsHide:true,detached:true,stdio:'ignore'}).unref();
  }
  let states;
  for(let i=0;i<(start?12:1);i++){
    states=await Promise.all(services.map(async item=>{
      const status=await check(item);
      if(item.alternate && status!=='正常' && await check({...item,port:item.alternate})==='正常'){
        [item.port,item.alternate]=[item.alternate,item.port];
        return '正常';
      }
      return status;
    }));
    if(states.every(s=>s==='正常'))break;
    if(start)await wait(600);
  }
  services.forEach((item,i)=>console.log(item.name+'  '+states[i]+'  http://127.0.0.1:'+item.port+(item.entry||'/')));
  if(states.some(s=>s!=='正常')){console.error('请检查本机运行环境或端口。日志 '+log);process.exitCode=1;}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
