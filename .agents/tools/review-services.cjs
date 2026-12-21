const path=require('node:path'),fs=require('node:fs');
module.exports=root=>{
  const services=[];
  const systems=fs.existsSync(path.join(root,'01_现行规格'))?['.']:fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()&&!e.name.startsWith('.')&&fs.existsSync(path.join(root,e.name,'01_现行规格'))).map(e=>e.name);
  for(const system of systems){
    const proto=path.join(root,system,'02_现行原型');
    if(!fs.existsSync(proto)||!fs.lstatSync(proto).isDirectory())continue;
    for(const entry of fs.readdirSync(proto,{withFileTypes:true})){
      const end=entry.name,dir=path.join(proto,end);
      if(!entry.isDirectory()||end==='80_共享资源'||!fs.existsSync(path.join(dir,'app.bundle.js')))continue;
      const key=dir.replaceAll('\\','/').toLowerCase();
      let hash=0;
      for(const c of key)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
      const port=20000+hash%20000;
      services.push({name:system+'/'+end,port,check:'/review/ready',match:'review-ready-'+hash,
        args:[path.join(__dirname,'opsx-cli/review-server.mjs'),'--system',system,'--end',end,'--port',String(port)]});
    }
  }
  return services;
};
module.exports.dynamic=true;
