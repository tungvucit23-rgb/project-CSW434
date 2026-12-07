"""Create reviewable one-click launchers and source snapshots; never package backend secret files."""
from pathlib import Path
import hashlib,json,shutil
from android import ROOT,OUTPUT
OUTPUT.mkdir(parents=True,exist_ok=True)
actions={'PREPARE':'python scripts\\presentation\\prepare.py --count 3','START':'python scripts\\presentation\\command.py start','STOP':'python scripts\\presentation\\command.py stop','RESET':'python scripts\\presentation\\command.py reset','CHECK':'python scripts\\presentation\\command.py check'}
for action,command in actions.items():
 text='@echo off\r\nchcp 65001 >nul\r\ncd /d "%~dp0..\\.."\r\n'+command+'\r\nif errorlevel 1 (echo NOT READY - see artifacts\\demo-presentation\\prepare.log & pause & exit /b 1)\r\n'
 (OUTPUT/(action+'_PRESENTATION.bat')).write_bytes(text.encode('utf8'))
# Keep old shortcuts safe: the user has selected a three-device presentation.
five=OUTPUT/'PREPARE_FIVE_DEVICES.bat'
if five.exists():
 legacy=OUTPUT/'legacy';legacy.mkdir(exist_ok=True)
 if not(legacy/five.name).exists():shutil.copy2(five,legacy/five.name)
 five.write_bytes(b'@echo off\r\necho Five-device preparation is disabled for this presentation.\r\necho Run PREPARE_PRESENTATION.bat for the three-device scenario.\r\nexit /b 1\r\n')
for file in (ROOT/'scripts/presentation').rglob('*'):
 if file.is_file()and'__pycache__'not in file.parts:
  target=OUTPUT/'automation'/file.relative_to(ROOT/'scripts/presentation');target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(file,target)
shutil.copy2(ROOT/'scripts/presentation/scenarios.json',OUTPUT/'scenario-config.json')
config={'defaultDeviceCount':3,'presentationDeviceCounts':[3],'defaultMode':'PRESENTER','targetSeconds':420,'dataMode':'CLEAN','dashboard':'http://127.0.0.1:4030','api':'http://127.0.0.1:4020','project':'demo-di-chung-ldplayer','rehearsalRequired':True}
(OUTPUT/'presentation-config.json').write_text(json.dumps(config,indent=2),encoding='utf8')
guide='''# Đi Chung Demo Studio

Run PREPARE_PRESENTATION.bat from this folder. The current presentation is designed for exactly three devices. Five-device launch shortcuts are disabled. Read docs/demo/THREE_DEVICE_SCRIPT.md in the checkout for the presenter narrative and per-device actions.

The launchers use the existing repository two directories above this kit. Keep this folder in artifacts/demo-presentation; backend dependencies stay in the checkout. The automation folder is a reviewable source snapshot. Python 3, Node 22+, JDK 21, installed npm dependencies and LDPlayer 9 are required. The local Unicode helper is built from included Java source; no third-party keyboard APK is needed.

PREPARE starts shared local services, restores the preserved emulator snapshot, seeds dedicated identities, discovers serials, installs the same standalone APK/helper, tiles windows and opens http://127.0.0.1:4030. It refuses new launches when measured RAM headroom is insufficient. READY preparation is not rehearsal acceptance.

Presenter Mode is the default: Start executes the first scene, then Next Scene advances one completed scene at a time. Full Auto executes subsequent scenes automatically; the seven-minute setting is a target, not a fabricated measured duration. AI calls, UI response and hardware determine actual duration.

Keyboard shortcuts work only while this dashboard has focus: Space Start/Pause/Resume; Right Arrow Next; R Retry; F Full Screen; Escape Emergency Stop. A physical clicker is UNVERIFIED until tested. No global keyboard hooks interfere with PowerPoint.

Clean mode creates the live group through native UI. Quick mode seeds the group and wishlist explicitly; seeded steps are not live creation evidence.

Each native device uses a distinct Firebase account. Business mutations in the ten scenes use UI actions. Independent REST and Firestore reads check results. Only preparation, Quick seed, snapshot and confirmed reset use setup APIs. Only the owner calls AI Planner. Provider results remain GEMINI/OPENAI/RULE_BASED as actually returned; simulated weather remains DEMO.

Scene 06 records one NO from Member A and one YES from Member B. Scene 07 owner YES reaches the real majority 2/3. Owner shows the official timeline, A shows the map and B opens notifications. The backend automatically applies the majority-approved proposal; there is no invented approval endpoint.

Pause stops new dispatches; an already dispatched write may still commit. Stop leaves backend, emulator and data running. Retry reconciles authoritative state; an uncertain write is fenced rather than blindly repeated. Skip is recorded SKIPPED. Reset requires typing RESET and archives the checkpoint and exports a database snapshot, then starts a new run; ALL existing groups and plans are preserved.

Desktop layout uses the actual primary working area. Device cards show low-overhead checkpoint screenshots, not a fake live stream. The APK stays open after the final scene. Use normal window switching if PowerPoint occupies the same monitor.

Tile Devices and Focus pin only the presentation windows. Release Windows unpins them. The dashboard uses its own Edge profile and a compact top bar on a single monitor. For a new clean run after COMPLETE, Reset Demo with RESET confirmation, then Start in Presenter Mode.

Source changes include stable UI selectors, navigation-only demo links guarded by EXPO_PUBLIC_PRESENTATION_DEMO and productionBuild, and lower Java/Gradle auto-import pressure in this workspace. Original editor settings are backed up in editor-settings-before.json. Remove the added Java presentation settings when full Java IDE import is desired; CLI Android builds continue to work.

Read REHEARSAL_REPORT.md for actual acceptance. Checkpoint.json, execution.jsonl, captures, diagnostics and metrics.json contain local evidence. No success is claimed merely because scripts exist.
'''
(OUTPUT/'PRESENTATION_GUIDE.md').write_text(guide,encoding='utf8')
shutil.copy2(ROOT/'docs/demo/DEMO_GUIDE.md',OUTPUT/'DEMO_GUIDE.md')
shutil.copy2(ROOT/'docs/demo/SPEAKER_CUES.md',OUTPUT/'SPEAKER_CUES.md')
trouble='''# Troubleshooting

- NOT READY / low RAM: close unused IDEs and Java tools, then retry Prepare. The controller does not kill unrelated applications. Three-device mode still needs memory for three Android guests, Express and Firebase. Do not call a three-device result five-device acceptance.
- Build: run powershell -ExecutionPolicy Bypass -File scripts/presentation/build-apk.ps1 from repository root, then python scripts/presentation/build-helper.py. The source fingerprint prevents installing a stale non-presentation APK.
- ADB missing: inspect devices.json and hardware.json. Run hardware.ps1 Health with the correct Count to rediscover actual serials. Never assume emulator ports and never use unscoped ADB shell commands.
- Windows sandbox: LDConsole inside a restricted sandbox may falsely report all guests stopped. Verify in the same desktop session with access to LDPlayer IPC before diagnosing a crash.
- One unresponsive guest: Stop automation, run python scripts/presentation/recover.py --index N for the dedicated instance, then Prepare. This restarts only that guest and never replays business writes. Read devices.json for the actual index.
- Repeated preparation: a process lock prevents overlapping Prepare. Installed APK hashes are checked before installation, preserving identical existing apps and sessions.
- Slow UI / keyboard / dialog: Pause, inspect captures/diagnostics, hide keyboard or dismiss only understood system dialogs, then Retry. Do not dismiss a destructive business confirmation blindly.
- API/Socket reconnect: restore shared services with node scripts/demo/launch.mjs services. Clients refetch persisted state. Do not reset the whole emulator after one failed tap.
- Unknown write outcome: read the matching API/Firestore record. If it committed, scene retry reuses it. If a dispatched write is still uncertain, the controller refuses blind repetition; inspect checkpoint.json and diagnose first.
- AI unavailable: the UI and evidence retain the actual RULE_BASED fallback badge. Do not edit screenshots or relabel fallback as Gemini.
- Backend secrets: provider keys remain only in apps/server/.env.ai.local. Never copy that file into the demo kit or client environment.
- STOP_PRESENTATION stops automation, not services. Use the original STOP_DEMO only after saving and finishing presentation; it exports data before shutting down the managed local stack.
'''
(OUTPUT/'TROUBLESHOOTING.md').write_text(trouble,encoding='utf8')
accounts=['owner','member-a','member-b']
rows=['# Local Emulator Demo Accounts','','Password for these disposable local fixtures: DemoOnly!437','','| Device | Account | Firebase UID |','|---|---|---|']
for i,role in enumerate(accounts):rows.append(f'| {i+1} | {role}@presentation.test | presentation-{role} |')
(OUTPUT/'DEMO_ACCOUNTS.md').write_text('\n'.join(rows)+'\n',encoding='utf8')
report=OUTPUT/'REHEARSAL_REPORT.md'
if not report.exists():report.write_text('# Rehearsal report\n\nNOT READY. Automation source prepared; no complete native rehearsal has been verified yet. Read PREPARE_RESULT.json for the latest hardware gate and rehearsal-latest.json when a real run exists. Offline controller tests do not count as rehearsal.\n',encoding='utf8')
print('Presentation kit prepared; default three-device mode; rehearsal remains independently required')
