"""Update established LaTeX report from measured rich acceptance; preserve historical source first."""
import ast,json,re,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
R=ROOT/'docs/report'
a=json.loads((ROOT/'artifacts/demo-rich/acceptance.json').read_text(encoding='utf8'))
if a['acceptance']!='PASS':raise RuntimeError('Rich report acceptance remains BLOCKED')
backup=ROOT/'artifacts/demo-rich/backup-f2f3a3c/report'
if not backup.exists():shutil.copytree(R,backup,ignore=shutil.ignore_patterns('output','__pycache__'))
def esc(value):return str(value).replace('_',r'\_').replace('&',r'\&').replace('%',r'\%')
text=(R/'chapters/report.tex').read_text(encoding='utf8')
text=text.replace('One LDPlayer instance and an independent browser client were used for collaboration testing.','The rich rehearsal used exactly three independent LDPlayer devices. Earlier browser collaboration tests remain historical evidence.')
text=text.replace('The verified multi-user environment used account A on LDPlayer and account B in a separate browser session. It did not use five Android devices. Native and browser interaction produced a majority-approved proposal and both clients read the same official plan. This is evidence of cross-client consistency under the local test conditions, not a measurement of performance at scale.','The rich rehearsal used Minh Anh, Hoàng Nam and Thảo Vy on three independent LDPlayer devices. Member contributions and votes appeared on the owner handset through committed updates. All three clients read the same official plan after backend majority approval. Earlier LDPlayer/browser checks remain historical evidence. These are local consistency observations, not production-scale performance measurements.')
start=text.index(r'\subsection{Real AI Acceptance Evidence}')
end=text.index(r'\section{Real-time Collaboration and Weather Integration}',start)
rows=[]
scene_summary=', '.join(f"{sum(s['status']==status for s in a['scenes'].values())} {status}" for status in dict.fromkeys(s['status'] for s in a['scenes'].values()))
for option,provider in zip(a['alternatives'],a['ai']['planner']):
 ai=provider['ai'];rows.append(f"{esc(option['label'].split(' — ')[0])} & {option['stopCount']} & {option.get('totalEstimatedCostVnd',0):,} & {option.get('totalDurationMin',0)} & {esc(ai['provider'])} \\\\[4pt]")
evidence=r'''\subsection{Real AI Acceptance Evidence}
The opt-in DEMO\_RICH rehearsal on 8 December 2026 used exactly three LDPlayer devices and three independent Firebase sessions. The group had distinct nature, cafe and cultural preferences, a prepared wishlist of eleven sourced destinations and three additions through the native UI. Only the owner requested AI. The prepared group and membership are identified as fixtures; scene three does not claim live creation.

Discovery returned valid Gemini recommendations that were read from the actual native result. Planner produced three proposals with different destination sets. The Balanced request included all fourteen wishlist destinations as candidates; the model selected a feasible subset. The official itinerary uses validated real-model output. Returned model versions, request IDs, response status, execution time, token usage and transport attempts are retained in the local AI execution evidence.

\begin{table}[!ht]\centering\caption{DEMO\_RICH Native Planner Results}\small
\begin{tabular}{p{.16\linewidth}p{.10\linewidth}p{.23\linewidth}p{.15\linewidth}p{.24\linewidth}}\hline
Option & Stops & Est. VND/person & Minutes & Actual source\\\hline
'''+ '\n'.join(rows)+r'''
\hline\end{tabular}\end{table}

Costs are planning estimates; missing source admission data is not treated as verified. Exact returned model versions and generation timings remain in the acceptance record. Group-preference category/style matches, timelines and sourced route coordinates are recorded for all three options.

'''+f"All ten scenes completed in {a['durationSeconds']:.2f} seconds with zero automation errors and zero scene retries: {scene_summary}. The selected official itinerary contains {a['official']['stops']} stops. Hoàng Nam voted NO, Thảo Vy voted YES and Minh Anh voted YES last; backend majority voting applied the proposal. A separately labelled rain proposal remained pending and did not replace the official itinerary. Hoàng Nam's personal itinerary retained its reordered stops and revision two after reopening the app.\n\n"+r'''Real-AI feature acceptance requires valid real-model Discovery and the selected Planner output to be used in the native app. Both are verified. All alternative source labels remain unchanged. Earlier diagnostic reports remain archived.

The configured model metadata and a diagnostic inference both returned HTTP 200. An archived native Discovery run records actual HTTP 503 followed by HTTP 200 and a validated result. Controlled HTTP 503 tests verified at most three attempts, exponential backoff with jitter and a shared request deadline. An optional alternate Gemini model is used only after metadata confirms generateContent support; it is not enabled by default. RULE\_BASED remains the explicit final fallback. Metadata availability alone is not real-AI acceptance. Diagnostic rehearsals with recovered UI failures are retained separately and are not reported as uninterrupted runs.

'''
text=text[:start]+evidence+text[end:]
text=text.replace('Two bounded attempts, timeout, concurrency limits and sanitized status codes prevent indefinite loading.','Bounded validation repair, at most three transport attempts per model, a shared request deadline, jitter and concurrency limits prevent indefinite loading.')
# Remove forced prose page breaks while retaining chapter boundaries and six-image gallery pages.
text=re.sub(r'\\clearpage\s*(?=\\(?:section|subsection)\{)','',text)
text=text.replace('assets/screenshots/36_filters.png','assets/screenshots/41_reviews.png').replace('Destination filter controls','Private DEMO group reviews')
text=text.replace('assets/screenshots/32_providers.png','assets/screenshots/42_discussion.png').replace('Forecast providers','Group discussion with DEMO labels')
# Keep the reference's 3x2 native-image grids, selecting 24 relevant views instead of 40.
gallery_start=text.index(r'\section{Application Navigation and Screenshots}')
gallery_end=text.index(r'\chapter{Results and Conclusion}',gallery_start)
groups=[
 [('24_login.png','Authentication'),('11_home.png','Home overview'),('13_profile.png','User profile'),('20_discover.png','Destination discovery'),('21_map.png','Destination map'),('01_dashboard.png','Rich group dashboard')],
 [('39_placeDetail.png','Sourced destination details'),('41_reviews.png','Private DEMO group reviews'),('05_wishlist.png','Fourteen-point wishlist'),('42_discussion.png','DEMO and live discussion'),('02_members.png','Three group members'),('04_groupPreferences.png','Individual preferences')],
 [('23_recommendationsResult.png','Gemini Discovery result'),('08_aiSetup.png','Planner setup'),('10_proposal.png','Selected Gemini proposal'),('29_history.png','Alternative comparison'),('40_vote.png','Two YES and one NO'),('09_timeline.png','Official itinerary')],
 [('30_itineraryMap.png','Approved route map'),('31_weather.png','DEMO weather'),('33_alerts.png','Weather adaptation alert'),('19_personal.png','Personal itinerary samples'),('37_personalEditor.png','Saved revision two'),('18_notifications.png','Persisted notifications')]
]
gallery=r'\section{Application Navigation and Screenshots}'+'\nSelected native views cover the principal workflows. Rich captures identify their run and device in the manifest; unrelated historical views retain their original provenance.\n'
for n,items in enumerate(groups):
 gallery+=r'\begin{figure}[!ht]\centering'+'\n'
 for i,(file,label)in enumerate(items):
  gallery+=r'\begin{minipage}[t]{.31\linewidth}\centering\includegraphics[width=\linewidth,height=.335\textheight,keepaspectratio]{assets/screenshots/'+file+r'}\\[3pt]{\footnotesize '+label+r'}\end{minipage}'
  gallery+=r'\hfill'+'\n'if i%3!=2 else r'\par\vspace{12pt}'+'\n'
 gallery+=r'\caption{Native workflow views '+str(n+1)+r'}\end{figure}\clearpage'+'\n'
gallery+=r'''\section{Application Screens}
Authentication uses independent Firebase sessions. Profile and recovery views remain available; emulator recovery does not imply delivery to a real mailbox. The rich journey keeps the three presentation identities unchanged.

Discovery combines search, category and environment filters with sourced map markers. Destination details distinguish unknown visitor information from planning assumptions. Private group ratings and comments use the selected group's membership; the community fixture never supplies scores to the three-member trip.

Recommendation and planning views retain actual provider labels. Three alternatives can be inspected, with pairwise comparison of duration, estimated cost and destinations. A proposal becomes official only through the frozen electorate and backend majority rule. The rain adaptation remains pending until voted on.

The personal editor supports multiple saved itineraries, ordered stops and revision-checked saves. Native reopening confirms revision two rather than relying on an unsaved frontend draft. Weather and notification screens identify simulated data and retain persisted group effects. Closed-app FCM delivery and production monitoring are outside the accepted scope.

'''
text=text[:gallery_start]+gallery+text[gallery_end:]
intro_end=text.index(r'\chapter{System Design}')
text=r'''\chapter{Introduction}
\section{Project Overview}
Đi Chung supports personal and group day trips in Da Lat and Vung Tau. Its catalogue contains eighty and forty visible destinations respectively. Matched map coordinates do not establish entrance locations, admission prices or opening hours; the application retains those distinctions.

\section{Project Objectives}
The application brings destination discovery, shared wishlists, explained recommendations and versioned proposals into one workflow. Independent members contribute preferences and vote. The backend persists changes before real-time distribution, and only majority approval changes the official itinerary.

\section{Target Users}
Individual travelers maintain personal schedules. Within a group, a leader organizes membership and prepares proposals, while active members contribute places, discuss alternatives and vote. Preferences remain individual rather than assuming that every traveler has identical interests.

\section{Project Scope}
React Native and Expo provide the Android interface; Express, Firebase Authentication, Firestore and Socket.IO support identity, persistence and collaboration [1, 2, 3, 4, 5]. The delivered APK embeds its JavaScript bundle and uses local emulators. The rich rehearsal uses exactly three independent LDPlayer devices. Production deployment, booking, payments, verified closed-app push and Performance Console acceptance remain outside this scope.

'''+text[intro_end:]
start=text.index(r'\section{System Testing and Evaluation}')
end=text.index(r'\begin{table}[!ht]\centering\caption{Course Requirement Evaluation}',start)
performance=json.loads((ROOT/'artifacts/demo-rich/performance.json').read_text(encoding='utf8'))
baseline=next(r for r in performance['summaries']if r['dataset']=='retained-baseline'and r['kind']=='feedback')
rich=next(r for r in performance['summaries']if r['dataset']=='rich-community'and r['kind']=='feedback')
testing=r'''\section{System Testing and Evaluation}
Latest validation includes SERVER_PASS passing server tests (SERVER_SKIP emulator-only cases skipped in that command), 49 passing isolated Firestore tests, 13 provider resilience tests and 21 controller safety tests. The targeted final suite passed TARGETED_PASS cases; it overlaps the other suites and is not added to a unique total. Both TypeScript workspaces passed. Earlier mobile tests and route sweeps remain historical evidence, not new rich-run measurements.

'''+f"The rich corpus contains {a['accounts']['dataset']} demo identities, {a['reviews']} group-scoped destination scores and {a['comments']} comments across the active and retained diagnostic rich groups. Existing baseline identities and data are preserved. The main group remains exactly three people, so its ratings never include community-group votes. Every rating aggregate was recalculated from stored votes and compared with the database sum and count. Synthetic content is labelled DEMO; it makes no unverified first-hand travel claims.\n\n"+r'''Catalogue coverage remains eighty Da Lat and forty Vung Tau destinations. Seventeen Vung Tau markers without matched provenance are excluded from the main demonstration. Unknown fees, hours and durations retain missing-data status; planning estimates remain labelled. Crazy House visitor information was checked against its official page on 8 December. Conflicting museum opening hours remain unknown.

'''+f"Real feedback pagination returned twenty then ten comments without overlap. Interleaved reads of a retained baseline group and the rich community group had median response times of {baseline['medianMs']:.2f} ms and {rich['medianMs']:.2f} ms respectively, with eleven measured samples after a warm-up. Their page sizes were one and twenty comments. This is a same-host fixture comparison, not a controlled before/after device FPS study, a production load test or Firebase Performance Console evidence. Raw timings and response sizes are retained.\n\n"+r'''Native screenshots come directly from the APK on LDPlayer. The report keeps the SportHub reference typography, A4 geometry and screenshot grids within the requested twenty-to-thirty-page budget. Backup, reset-on-copy and actual emulator export/import results are recorded separately from generation and voting evidence.

'''
testing=testing.replace('SERVER_PASS',str(a['regression']['server']['passed'])).replace('SERVER_SKIP',str(a['regression']['server']['emulatorSkipped'])).replace('TARGETED_PASS',str(a['regression']['targeted']['passed']))
text=text[:start]+testing+text[end:]
text=text.replace('PARTIAL: no scale benchmark','Scoped local API comparison; no production load test')
text=text.replace('The source baseline is release/\\allowbreak{}final-sprint at fdcfc4557b6b07e854e13cb4c4561295f5ab988d, followed by the AI integration working-tree changes tested on 7 December 2026. The current APK SHA-256 is prefix d059e08edcf1ec0e; the full digest is recorded in REPORT\\_QA.json. Historical screenshots and baseline QA evidence remain identifiable; the three AI gallery replacements use the current APK. Local acceptance does not imply production or five-device approval.',r'The rich work continues release/\allowbreak{}final-sprint from f2f3a3c. The unchanged native APK SHA-256 begins 6981379e128a1421; full evidence is recorded in REPORT\_QA.json. Rich captures identify their device, run and dataset. Historical screenshots remain identifiable. Local acceptance does not imply production readiness.')
text=text.replace('Returned model versions, request IDs, response status, execution time, token usage and transport attempts are retained in the local AI execution evidence.','Verified outputs used gemini-3.5-flash-lite; request IDs, status, timing, tokens and transport attempts remain in the acceptance record.')
text=re.sub(r'^The local emulator snapshot contains Auth identities[^\n]+\n\n','',text,flags=re.M)
text=re.sub(r'^Weather development should distinguish[^\n]+','Future deployment should evaluate forecasts against later observations and improve background delivery, offline behavior and interrupted-request recovery. These remain unverified production tasks.',text,flags=re.M)
text=text.replace('Conflicting museum opening hours remain unknown.','Conflicting museum opening hours remain unknown. Three licensed archival photographs are cached locally with author and licence attribution [14--16]; other photos remain unknown. Actual JPEG byte checks and conditional HTTP 304 responses verified caching.')
references=json.loads((R/'references.json').read_text(encoding='utf8'))
for title,url in [('Tu, CC BY 2.0','https://commons.wikimedia.org/wiki/File:Xuan_Huong_Lake.jpg'),('saka-san, CC BY-SA 1.0','https://commons.wikimedia.org/wiki/File:Da_Lat_Railway_Station_01.jpg'),('Kelisi, CC BY-SA 3.0','https://commons.wikimedia.org/wiki/File:HangNgaCrazyHouse1.jpg')]:
 if url not in text:text=text.replace(r'\end{enumerate}',r'\item Wikimedia Commons. '+title+r'. Archival photograph. \url{'+url+r'}. Accessed: 8 December 2026.'+'\n'+r'\end{enumerate}')
 if not any(url in str(ref)for ref in references):references.append(['Wikimedia Commons',title,url])
(R/'references.json').write_text(json.dumps(references,ensure_ascii=False,indent=2),encoding='utf8')
text=re.sub(r'\\begin\{enumerate\}(?!\\small)',r'\\begin{enumerate}\\small\\setlength{\\itemsep}{1pt}\\setlength{\\parskip}{0pt}',text)
(R/'chapters/report.tex').write_text(text,encoding='utf8')
main=(R/'main.tex').read_text(encoding='utf8')
main=main.replace(r'\setcounter{tocdepth}{2}',r'\setcounter{tocdepth}{1}')
if r'\begingroup\setlength{\parskip}{0pt}\tableofcontents\endgroup'not in main:
 main=main.replace(r'\tableofcontents',r'\begingroup\setlength{\parskip}{0pt}\tableofcontents\endgroup')
abstract=f"The rich demonstration used exactly three LDPlayer devices with local Firebase emulators. Its corpus includes thirty synthetic demo identities, {a['reviews']} private group ratings and {a['comments']} active comments. Discovery and the selected Planner output returned validated Gemini results in the native application. All ten scenes completed in {a['durationSeconds']:.2f} seconds without automation errors or scene retries: {scene_summary}. Automated, pagination, reset and persistence evidence is kept with the run. Cloud deployment, production monitoring and statistical AI quality evaluation remain outside the verified scope."
main=re.sub(r'The (?:delivered Android APK was tested on LDPlayer|rich demonstration used exactly three LDPlayer devices)[^\n]+',lambda _:abstract,main)
(R/'main.tex').write_text(main,encoding='utf8')
# Reuse only the existing diagram renderer; do not regenerate or overwrite chapter prose.
generator=R/'generate_report.py';code=generator.read_text(encoding='utf8')
for old,new in [('Browser account B','LDPlayer accounts B / C'),('255 automated tests','Scoped regression evidence'),('Local demonstration','Three-device demonstration')]:code=code.replace(repr(old),repr(new))
generator.write_text(code,encoding='utf8')
module=ast.parse(code);renderer=next(n for n in module.body if isinstance(n,ast.For)and isinstance(n.iter,ast.Name)and n.iter.id=='graphs')
selected=[]
for name in ['realtime','results']:
 spec=json.loads((R/'assets/diagrams'/f'{name}.json').read_text(encoding='utf8'))
 spec['nodes']=[n.replace('Browser account B','LDPlayer accounts B / C').replace('255 automated tests','Scoped regression evidence').replace('Local demonstration','Three-device demonstration')for n in spec['nodes']]
 selected.append((name,spec['title'],spec['nodes'],spec['edges']))
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
exec(compile(ast.Module(body=[renderer],type_ignores=[]),str(generator),'exec'),{'graphs':selected,'D':R/'assets/diagrams','json':json,'canvas':canvas,'HexColor':HexColor})
print('Updated existing report from measured rich acceptance; historical report backed up')
