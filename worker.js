importScripts('cpp.js');
onmessage=(e)=>{const {src,tests,id}=e.data;let r;try{r=MiniCpp.judge(src,tests);}catch(x){r={status:'RE',msg:String(x&&x.message||x),passed:0,total:tests.length};}postMessage({id,r});};
