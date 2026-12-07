"""Render acceptance from recorded native runs, never infer success from preparation or offline tests."""
import json
from datetime import datetime
from android import OUTPUT

def load(path):
 try:return json.loads(path.read_text(encoding='utf-8-sig'))
 except (OSError,ValueError):return {}
def render():
 latest=load(OUTPUT/'rehearsal-latest.json');prep=load(OUTPUT/'PREPARE_RESULT.json');build=load(OUTPUT/'build-info.json')
 reports={}
 for path in sorted(OUTPUT.glob('rehearsal-*.json')):
  if path.name=='rehearsal-latest.json':continue
  result=load(path)
  if result:reports[result.get('context',{}).get('runId',path.stem)]=result
 if latest:reports[latest.get('context',{}).get('runId','latest')]=latest
 lines=['# Đi Chung — Native Presentation Acceptance','','Generated from runtime evidence at '+datetime.now().astimezone().isoformat()+'.','','Current presentation scope: **three devices**, selected by the user.','Latest recorded conclusion: **'+latest.get('conclusion','NOT READY')+'**.','Three-device conclusion: **'+latest.get('threeDeviceConclusion','NOT READY')+'**.','Five-device mode is outside the current presentation scope; no five-device acceptance is claimed.','','Preparation: '+prep.get('status','NOT_RUN')+'; '+str(prep.get('requestedDevices','?'))+' requested devices; '+str(prep.get('startupSeconds','unmeasured'))+' seconds. Preparation alone is not rehearsal acceptance.','','APK: `DiChung-Presentation.apk`; SHA-256 `'+build.get('sha256','UNVERIFIED')+'`.','','## Recorded runs','','| Run | Mode | Devices | Passed scenes | Execution seconds | Wall seconds | Retries | Runtime errors |','|---|---|---:|---:|---:|---:|---:|---:|']
 for run,r in reports.items():
  count=sum(s.get('status')=='PASS'for s in r.get('scenes',{}).values())
  lines.append(f"| {run} | {r.get('mode')} | {r.get('deviceCount')} | {count}/10 | {r.get('durationSeconds')} | {r.get('wallSeconds')} | {r.get('retryCount')} | {r.get('runtimeErrorCount')} |")
 lines+=['','Execution includes scene work and automatic holds. Wall time includes presenter pauses, diagnosis and manual gaps. A diagnostic run with recovered failures must not be described as an uninterrupted clean run.','','## Latest scene results','','| Scene | Status | Seconds | Attempts |','|---|---|---:|---:|']
 for i in range(1,11):
  sid=str(i).zfill(2);entry=latest.get('scenes',{}).get(sid,{})
  lines.append(f"| {sid} | {entry.get('status','NOT_RUN')} | {entry.get('elapsedSeconds','—')} | {entry.get('attempts',0)} |")
 lines+=['','## Provider evidence','','Discovery native badge: '+str(latest.get('context',{}).get('discoveryEvidence',{}).get('source','NOT_VERIFIED'))+'.','','| Plan | Engine | Provider | Model | Model milliseconds | Validation | Status |','|---|---|---|---|---:|---|---|']
 for plan in latest.get('context',{}).get('providers',[]):
  ai=plan.get('ai')or{}
  lines.append(f"| {plan.get('planId')} | {plan.get('engine')} | {ai.get('provider','RULE_BASED')} | {ai.get('model','—')} | {ai.get('executionMs','—')} | {ai.get('validation','—')} | {ai.get('providerStatus','—')} |")
 lines+=['','RULE_BASED remains an honest fallback and does not count as a real-model request. Only the leader initiates group planning. Weather rain scenarios are labelled DEMO; official plans still require voting.','','## Resources and evidence','','Latest recorded resource sample summary: `'+json.dumps(latest.get('resources',{}))+'`.','', '- `checkpoint.json`, `execution.jsonl`, `metrics.json`: current local state and observations.', '- `captures/`: actual native checkpoint PNGs; filenames include the run ID for newer runs.', '- `runs/`: archived diagnostic evidence when copied before reset.', '- `pause-resume-runtime.json`, `emergency-stop-runtime.json`: observed control checks.', '- `security-audit.json`: exact secret-value scan of publishable source and APK assets.', '', 'A physical clicker and a second monitor remain unverified. Five-device readiness requires all five actual Android instances and ten genuine native scenes; three-device results do not satisfy it. No emulator is automatically closed at the end.','']
 (OUTPUT/'REHEARSAL_REPORT.md').write_text('\n'.join(lines),encoding='utf8')
 print('Runtime acceptance report generated from recorded results')
if __name__=='__main__':render()
