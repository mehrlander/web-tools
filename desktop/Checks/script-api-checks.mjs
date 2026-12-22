import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

// Runs inside companion-checks' isolated state/output folders, never the user's
// saved catalog. Only the harmless scripts below are executed.
export async function scriptApiChecks(base, owner, local, check) {
  const headers={...owner,Origin:base.replace(/^http:/,'https:'),'X-WebTools-Action':'1','Content-Type':'application/json'};
  const call=(path,options={})=>fetch(base+path,{headers:owner,...options});
  const post=(path,body,custom=headers)=>call(path,{method:'POST',headers:custom,...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})});
  for(const path of ['/api/v1/scripts','/api/v1/script-runs']) {
    check((await call(path,{headers:{}})).status===403&&(await call(path,{headers:{'Tailscale-User-Login':'other@example.test'}})).status===403,'Script records require the owner.');
    check((await call(path+'?extra=1')).status===400,'Script reads reject query parameters.');
  }
  check((await call('/scripts.js')).status===200,'The Scripts interface is an explicit owner-only asset.');
  const catalog=await(await call('/api/v1/scripts')).json();
  check(catalog.available&&catalog.scripts.length===0&&catalog.workingRoots.some(r=>r.key==='outputs'),'An empty local catalog reports execution availability and named working folders.');
  check((await(await call('/api/v1/script-runs')).json()).runs.length===0,'Opening script records starts no work.');
  const draft={name:'Unicode API fixture',script:"param()\nWrite-Output 'Café ✓'\n[Console]::Error.WriteLine('fixture stderr')\nexit 7",workingRoot:'outputs',workingPath:'',timeoutSeconds:20};
  for(const invalid of [owner,{...headers,Origin:'https://foreign.example'},{...headers,Origin:'http://fixture.example.ts.net'},{...headers,'Sec-Fetch-Site':'cross-site'},{...headers,'X-WebTools-Action':''}])
    check((await post('/api/v1/scripts',draft,invalid)).status===403,'Script saves require deliberate same-origin owner access.');
  check((await post('/api/v1/scripts?extra=1',draft)).status===403,'Script mutations reject query parameters.');
  const wrongType=await post('/api/v1/scripts',draft,{...headers,'Content-Type':'text/plain'});
  assert.equal(wrongType.status,415,'Script submission is bounded JSON, not a generic command body: '+await wrongType.text());
  for(const body of ['[]','{','{"name":"a","name":"b"}',{...draft,exe:'cmd.exe'},{...draft,script:'x'.repeat(65537)},{...draft,workingPath:'../outside'},{...draft,workingRoot:'arbitrary'},{...draft,timeoutSeconds:3601}])
    check((await post('/api/v1/scripts',body)).status===400,'Malformed, oversized or out-of-contract script fields are rejected.');
  check((await post('/api/v1/scripts',' '.repeat(512*1024+1))).status===413,'Script JSON has a hard streaming size bound.');
  const save=await post('/api/v1/scripts',draft), saved=(await save.json()).script;
  check(save.status===201&&saved.id&&saved.revision&&saved.script===draft.script,'Save returns the exact reviewed script and revision.');
  check(!(JSON.stringify(saved)).includes('Bearer '),'Script records contain no access token.');
  const read=await(await call('/api/v1/scripts/'+saved.id)).json();
  check(read.script===draft.script,'A saved script can be reviewed before execution.');
  check((await post('/api/v1/scripts',{...draft,id:saved.id,expectedRevision:'0'.repeat(64)})).status===409,'Stale edits cannot replace another saved revision.');
  const requestId=randomUUID(), route='/api/v1/scripts/'+saved.id+'/runs', start={requestId,revision:saved.revision};
  const update='/api/v1/desktop/scripts/update',leaseId=randomUUID(),localAction={...local,'X-WebTools-Action':'1','Content-Type':'application/json'};
  check((await post(update,{requestId:leaseId,seconds:120})).status===403,'The phone owner cannot reserve the local-only installation gate.');
  check((await call(update,{headers:localAction})).status===405,'Reading an update gate does not close script admission.');
  const lease=await post(update,{requestId:leaseId,seconds:120},localAction);
  check(lease.status===200&&(await lease.json()).idle===true,'A local updater can atomically pause an idle runner.');
  check((await post(route,start)).status===503&&(await(await call('/api/v1/scripts')).json()).available===false,'A maintenance lease prevents new runs while an idle host is prepared for update.');
  check((await post(update+'/resume',{leaseId:randomUUID()},localAction)).status===409,'Another lease cannot reopen script admission.');
  check((await post(update+'/resume',{leaseId},localAction)).status===200,'The owning updater can reopen admission after a deferred installation.');
  check((await call(route,{headers})).status===405,'GET cannot start execution.');
  const submissions=await Promise.all([post(route,start),post(route,start)]), replies=await Promise.all(submissions.map(r=>r.json()));
  check(submissions.filter(r=>r.status===202).length===1&&submissions.filter(r=>r.status===200).length===1&&replies.every(r=>r.run.id===requestId),'Concurrent duplicate submissions create exactly one durable run.');
  check((await post(route,{requestId,revision:'0'.repeat(64)})).status===409,'Reusing a request ID for different input is a conflict.');
  let run;
  for(let n=0;n<300;n++) {
    const response=await call('/api/v1/script-runs/'+requestId);assert.equal(response.status,200);run=await response.json();
    if(!['queued','running'].includes(run.status))break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  check(run.status==='failed'&&run.exitCode===7&&run.stdout.includes('Café ✓')&&run.stderr.includes('fixture stderr'),'PowerShell preserves Unicode stdout, stderr and the actual nonzero exit status.');
  check((await post('/api/v1/script-runs/'+requestId+'/cancel')).status===200,'Cancelling a finished run is idempotent.');
  const updated=(await(await post('/api/v1/scripts',{...draft,id:saved.id,expectedRevision:saved.revision,script:"Write-Output 'edited'"})).json()).script;
  check(updated.revision!==saved.revision&&(await(await call('/api/v1/script-runs/'+requestId)).json()).script===draft.script,'Run history retains the immutable reviewed source after later edits.');
  check((await post(route,start)).status===200,'An uncertain duplicate recovers its original run even after the script changes.');
  check((await post(route,{requestId:randomUUID(),revision:saved.revision})).status===409,'A fresh submission must use the current reviewed revision.');
  check((await post('/api/v1/scripts',draft,{...local,'X-WebTools-Action':'1','Content-Type':'application/json'})).status===201,'The authenticated local desktop can use the same bounded script contract.');
  const history=await(await call('/api/v1/script-runs')).json();
  check(history.runs.length===1&&history.runs[0].id===requestId&&!JSON.stringify(history).includes(draft.script),'History metadata reports the single execution without sending every source body.');
  console.log('Script API access, limits, revision and real PowerShell checks passed.');
}
