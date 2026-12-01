import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the actual view handlers with deferred API calls, including navigation.
function element(){return {disabled:false,hidden:false,value:'',textContent:'',innerHTML:'',children:[],setAttribute(k,v){this[k]=v;},append(...items){this.children.push(...items);},prepend(){},focus(){}};}
const input=element(),unit=element(),submit=element(),help=element(),grid=element();unit.value='ai-center';
const form=element();form.elements={file:input,unit};form.querySelector=s=>s==='[type=submit]'?submit:help;
const workspace=element();workspace.addEventListener=()=>{};workspace.querySelector=()=>grid;
const sandbox={window:{},document:{getElementById:id=>id==='workspace'?workspace:form,createElement:element},URL,history:{replaceState(){}}};
vm.runInNewContext(readFileSync('assets/js/management-shell.js','utf8'),sandbox);
const notices=[];
sandbox.window.MedManagementShell.showUploadFailures=notice=>notices.push(notice);
vm.runInNewContext(readFileSync('assets/js/management-views.js','utf8'),sandbox);
let requests=[],pending=[],libraryReads=0;
const api=async(path,method,file,headers)=>{
  if(method!=='POST'){libraryReads++;return {items:[]};}
  requests.push({path,file,headers});return new Promise((resolve,reject)=>pending.push({resolve,reject}));
};
const shell={unitName:id=>id,valid:()=>true,select(){},frame(){}};
const views=sandbox.window.MedManagementViews.create({session:{units:[{id:'ai-center',name:'AI'}],profile:{role:'unit_admin'}},base:'http://localhost/medresearch/',api,shell,message(){}});
await views.render('media');
const [summary,results,retry]=form.children;
assert.equal(input.multiple,true);
const file=(name,type='application/pdf',size=10)=>({name,type,size});
input.files=[file('<A>.pdf','application/pdf',15728640),file('retry.pdf'),file('B.pdf',''),file('large.pdf','application/pdf',15728641),file('invalid.txt','text/plain')];
input.onchange();
assert.match(summary.textContent,/5/);
assert.match(results.innerHTML,/&lt;A&gt;/);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
form.onsubmit({preventDefault(){}});form.onsubmit({preventDefault(){}});
assert.equal(requests.length,1);assert.equal(unit.disabled,true);assert.equal(input.disabled,true);
pending.shift().resolve({url:'media/a.pdf',size:10});await tick();
pending.shift().reject(Object.assign(Error('proxy rejected body'),{status:413}));await tick();
assert.equal(requests[2].headers['Content-Type'],'application/pdf');
pending.shift().resolve({url:'media/b.pdf',size:10});await tick();
assert.match(summary.textContent,/成功 2 個，失敗 3 個/);
assert.equal(requests.length,3);assert.equal(retry.hidden,false);assert.equal(submit.disabled,true);
assert.match(results.innerHTML,/符合每檔 15 MB 上限.*HTTP 413.*伺服器上傳限制/);
assert.match(results.innerHTML,/15\.00 MiB（15,728,641 位元組）.*超過每檔 15 MB 上限/);
assert.equal(notices.length,1);
assert.equal(notices[0].succeeded,2);
assert.equal(notices[0].failures.map(item=>item.name).join(','),'retry.pdf,large.pdf,invalid.txt');
assert.equal(notices[0].returnFocus,retry);
assert.match(grid.innerHTML,/&lt;A&gt;.pdf/);assert.match(grid.innerHTML,/B.pdf/);
retry.onclick();
assert.equal(requests.length,4);assert.equal(requests[3].file.name,'retry.pdf');
pending.shift().resolve({url:'media/retry.pdf',size:10});await tick();
assert.match(summary.textContent,/成功 3 個，失敗 2 個/);
assert.equal(notices[1].failures.map(item=>item.name).join(','),'large.pdf,invalid.txt');
assert.equal(requests.filter(r=>r.file.name==='<A>.pdf').length,1);
assert.equal(libraryReads,1);
// New selections release the fixed unit; old results are replaced.
input.files=[file('next.pdf')];input.onchange();assert.equal(unit.disabled,false);assert.equal(submit.disabled,false);
form.onsubmit({preventDefault(){}});
views.invalidate();pending.shift().resolve({url:'media/next.pdf',size:10});await tick();
assert.doesNotMatch(grid.innerHTML,/next.pdf/);
assert.equal(notices.length,2);
console.log('PASS batch upload: all files, sequential requests, busy guard, size/type rejection, MIME fallback, partial failure, retry without duplicate successes, escaping, fixed unit and stale view guard');
