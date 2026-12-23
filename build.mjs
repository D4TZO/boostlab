import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('public',{recursive:true});
await Promise.all(['index.html','shop.js'].map(f=>copyFile(f,'public/'+f)));
