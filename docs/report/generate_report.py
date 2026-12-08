"""Editable academic report source. Build diagrams and LaTeX without changing the app."""
from pathlib import Path
import json,re,subprocess,shutil,hashlib
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
R=Path(__file__).resolve().parent
ROOT=R.parents[1]
OUT=R/'output';OUT.mkdir(exist_ok=True)
D=R/'assets/diagrams';D.mkdir(parents=True,exist_ok=True)
def esc(s):
    return ''.join({'&':r'\&','%':r'\%','$':r'\$','#':r'\#','_':r'\_','{':r'\{','}':r'\}','~':r'\textasciitilde{}','^':r'\textasciicircum{}','\\':r'\textbackslash{}','/':r'/\allowbreak{}'}.get(c,c) for c in str(s))
graphs=[
('system','System Architecture',['Android / Expo client','Express REST + Socket.IO','Firebase Auth Emulator','Firestore Emulator','AI + weather adapters','Leaflet / OSM tiles'],[(0,1,'JSON / events'),(0,2,'sign in'),(1,2,'verify ID token'),(1,3,'Admin SDK'),(1,4,'validated inputs'),(0,5,'map WebView')]),
('backend','Backend Architecture',['Routes + Zod validation','Authentication middleware','Business services','Repository interfaces','Firestore adapters','Socket.IO / outbox'],[(0,1,'request'),(1,2,'authorized actor'),(2,3,'domain operation'),(3,4,'document access'),(4,5,'committed event')]),
('pipeline','Request and Response Pipeline',['Authenticated client','Rate limit + validation','Membership / ownership','Transaction + revision','JSON response','Event + REST refetch'],[(0,1,'HTTP'),(1,2,'valid input'),(2,3,'permission'),(3,4,'commit'),(3,5,'notify'),(5,0,'updated state')]),
('mobile','Mobile Application Architecture',['App context + routes','Screen components','API adapter','Firebase session / SecureStore','Socket.IO subscription','Map WebView / Leaflet'],[(0,1,'render'),(1,2,'commands'),(2,3,'bearer token'),(4,0,'invalidate / refresh'),(1,5,'map data')]),
('database','Firestore Database Structure',['users/{uid}','groups/{gid}','places/{id} + cities','plans/{pid}','comments/{id}','weatherChecks + outbox'],[(0,1,'members / invitations'),(1,2,'wishlist placeId'),(1,3,'groupId / currentPlanId'),(3,0,'votes/{uid}'),(4,1,'groupId'),(5,1,'groupId / events')]),
('folders','Backend Project Structure',['src/app.ts + index.ts','src/routes/','src/repositories/','src/firebase/','planner + recommendations','weather + realtime'],[(0,1,'mount'),(1,2,'data contracts'),(2,3,'Admin initialization'),(1,4,'generation'),(1,5,'collaboration')]),
('workflow','Group Travel Planning Workflow',['Create group','Invite / accept membership','Wishlist + preferences','Generate proposal','Frozen electorate votes','Approve official itinerary'],[(0,1,'organize'),(1,2,'collaborate'),(2,3,'leader command'),(3,4,'VOTING'),(4,5,'strict majority')]),
('integration','Wishlist Integration Flow',['Member presses Add','POST group wishlist','Verify active membership','Atomic wishlist write','REST response / outbox','Other client refetches'],[(0,1,'placeId'),(1,2,'ID token'),(2,3,'authorize'),(3,4,'commit'),(4,5,'wishlist event')]),
('ai','AI Recommendation and Planner Workflow',['Inputs + sourced places','Time / budget / weather facts','Gemini / OpenAI response','Schema + grounding checks','Rule-based fallback','Explained result / timeline'],[(0,1,'normalize'),(1,2,'bounded request'),(2,3,'structured output'),(3,4,'invalid / unavailable'),(3,5,'valid'),(4,5,'RULE_BASED')]),
('realtime','Real-time Multi-user Synchronization',['LDPlayer account A','LDPlayer accounts B / C','Socket.IO authorized rooms','Express business service','Firestore transaction','Outbox / event publisher'],[(0,3,'REST command'),(1,2,'room subscription'),(3,4,'persist'),(4,5,'durable intent'),(5,2,'publish'),(2,0,'refresh'),(2,1,'refresh')]),
('navigation','Mobile Navigation Hierarchy',['Login / register / recovery','Home + profile + settings','Discover / map / details','Personal itinerary editor','Groups / members / wishlist','Plans / votes / weather'],[(0,1,'session'),(1,2,'explore'),(1,3,'personal'),(1,4,'select group'),(4,5,'group workspace')]),
('results','Project Results Overview',['Android APK 1.0.0','Express API + Socket.IO','Auth + Firestore Emulator','Gemini Discovery + Planner','Scoped regression evidence','Three-device demonstration'],[(0,1,'connected'),(1,2,'persisted'),(1,3,'validated AI'),(4,0,'verification evidence'),(0,5,'LDPlayer'),(2,5,'snapshot restore')])]
for name,title,nodes,edges in graphs:
    spec=dict(title=title,nodes=nodes,edges=edges)
    (D/(name+'.json')).write_text(json.dumps(spec,indent=2),encoding='utf8')
    c=canvas.Canvas(str(D/(name+'.pdf')),pagesize=(510,225))
    positions=[(15+(i%3)*170,140-(i//3)*120) for i in range(len(nodes))]
    c.setFont('Times-Roman',8)
    label_boxes=[]
    for a,b,label in edges:
        import math
        x,y=positions[a];xx,yy=positions[b];x+=75;y+=22;xx+=75;yy+=22
        dx,dy=xx-x,yy-y
        t=min(75/abs(dx) if dx else 999,22/abs(dy) if dy else 999)
        sx,sy=x+dx*t,y+dy*t;ex,ey=xx-dx*t,yy-dy*t
        c.setStrokeColor(HexColor('#596572'));c.setLineWidth(.8)
        lx,ly=(x+xx)/2,(y+yy)/2
        if dy==0 and abs(dx)>180:
            sx,sy=x,y+22;ex,ey=xx,yy+22
            c.line(sx,sy,sx,216);c.line(sx,216,ex,216);c.line(ex,216,ex,ey)
            angle=-math.pi/2;ly=204
        else:
            c.line(sx,sy,ex,ey);angle=math.atan2(ey-sy,ex-sx)
            if dy==0:ly=y+31
        c.line(ex,ey,ex-7*math.cos(angle-.45),ey-7*math.sin(angle-.45));c.line(ex,ey,ex-7*math.cos(angle+.45),ey-7*math.sin(angle+.45))
        width=c.stringWidth(label,'Times-Roman',9)+8
        for delta in [0,14,-14,28,-28,42]:
            candidate=(lx-width/2,ly+delta-3,lx+width/2,ly+delta+9)
            if not any(candidate[0]<r[2] and candidate[2]>r[0] and candidate[1]<r[3] and candidate[3]>r[1] for r in label_boxes):
                ly+=delta;label_boxes.append(candidate);break
        c.setFillColor(HexColor('#ffffff'));c.rect(lx-width/2,ly-3,width,12,fill=1,stroke=0)
        c.setFillColor(HexColor('#333333'));c.setFont('Times-Roman',9);c.drawCentredString(lx,ly,label)
    for i,(x,y) in enumerate(positions):
        c.setFillColor(HexColor(['#e4efea','#e7eafa','#fff0df'][i%3]));c.setStrokeColor(HexColor('#667580'));c.roundRect(x,y,150,44,5,fill=1,stroke=1)
        words=nodes[i].split();lines=['']
        for word in words:
            if len(lines[-1]+' '+word)>25:lines.append(word)
            else:lines[-1]=(lines[-1]+' '+word).strip()
        c.setFillColor(HexColor('#152c37'));c.setFont('Times-Roman',11)
        for k,line in enumerate(lines):c.drawCentredString(x+75,y+27-k*13,line)
    c.save()

parts=[]
def p(s):parts.append(esc(s)+'\n\n')
def raw(s):parts.append(s+'\n')
def page():raw(r'\clearpage')
def chapter(n,title):raw(r'\chapter{'+esc(title)+'}')
def section(title):raw(r'\section{'+esc(title)+'}')
def sub(title):raw(r'\subsection{'+esc(title)+'}')
def fig(name,caption):
    content=r'\includegraphics[width=\linewidth]{assets/diagrams/'+name+'.pdf}'
    if name=='results':content=r'\includegraphics[width=.78\linewidth]{assets/diagrams/results.pdf}\hfill\includegraphics[width=.17\linewidth]{assets/screenshots/01_dashboard.png}'
    raw(r'\begin{figure}[!ht]\centering'+content+r'\caption{'+esc(caption)+r'}\end{figure}')
def table(caption,headers,rows,widths=None):
    n=len(headers);widths=widths or [round(.94/n,3)]*n
    raw(r'\begin{table}[!ht]\centering\caption{'+esc(caption)+r'}\small\begin{tabular}{'+''.join('p{'+str(w)+r'\linewidth}' for w in widths)+r'}\hline')
    raw(' & '.join(r'\textbf{'+esc(x)+'}'for x in headers)+r'\\\hline')
    for row in rows:raw(' & '.join(esc(x)for x in row)+r'\\[5pt]')
    raw(r'\hline\end{tabular}\end{table}')

chapter(1,'Introduction');section('Project Overview')
p('Đi Chung is a mobile application for planning individual and group day trips. Its central problem is the coordination of destination choices, schedules and budgets when several travelers participate in the same journey. A group organizer needs a shared plan, while each member needs a clear opportunity to express preferences and review changes. The application combines destination discovery, itinerary preparation and group decision making in one workflow.')
p('The implemented geographical scope covers Da Lat and Vung Tau. The visible catalogue contains 80 Da Lat destinations and 40 Vung Tau destinations. Geographic provenance is treated separately from tourism information: a coordinate matched to OpenStreetMap does not establish admission prices, opening hours or the location of an entrance. The interface retains Vietnamese labels and identifies unknown information rather than supplying unsupported facts.')
section('Project Objectives')
p('The project aims to reduce fragmented planning across messages and separate lists. Users can discover places, maintain a shared wishlist, prepare a constrained itinerary and decide whether to approve a proposal. Weather information provides additional context for indoor and outdoor activities. Recommendations explain the available evidence and identify whether their source is an external model or the rule-based engine.')
p('A second objective is consistency between independent clients. Changes are persisted through the backend before being communicated through Socket.IO. The official itinerary changes only after the required voting outcome; generating a candidate or reporting rain does not itself replace the approved plan. React Native and Expo provide the Android interface, while Express and Firebase support the implemented service boundary [1, 2, 3, 4].')
page();section('Target Users')
p('The application supports individual travelers and members of a travel group. An individual traveler can browse destinations and maintain personal itineraries without appointing a group leader. Within a group, the leader organizes membership and prepares itinerary proposals. Active members contribute destinations, discuss choices and vote. These are application roles associated with a particular group; there is no independently demonstrated commercial administrator role.')
p('Students and groups of friends are plausible users because the implemented journeys concern short trips with shared preferences and a per-person budget. The software does not assume that every member has identical interests. Preferences are stored for individual members and used as inputs to the recommendation and planning services. Permission checks distinguish collaborative contribution from leadership operations such as transfer of ownership or dissolution.')
section('Project Scope')
p('The delivered environment consists of an Android release-variant APK, an Express backend and local Firebase Authentication and Firestore emulators. A Windows launcher restores a saved emulator dataset, starts services, verifies health, configures ADB reverse and opens the installed application. One LDPlayer instance and an independent browser client were used for collaboration testing. The APK contains its JavaScript bundle and does not require Expo Go or Metro during demonstration.')
p('The implemented scope includes accounts, place discovery, maps, recommendation generation, personal itineraries, group membership, wishlists, comments, itinerary versions, voting, weather information and in-app notifications. Hotel reservations, flight booking, payments and commercial transport services are outside the scope. Real Gemini execution is verified locally for Discovery and Planner. Production HTTPS deployment, Firebase Cloud acceptance, Firebase Performance Console evidence and verified FCM delivery remain outside the demonstrated result. These distinctions guide the evaluation in Chapter 5.')

chapter(2,'System Design');section('System Architecture')
p('The client communicates with Express through authenticated JSON REST requests. Firebase Authentication establishes identity; the backend verifies Firebase ID tokens before accessing protected resources. Firestore stores the principal domain data in the demonstrated configuration. Socket.IO supplies group and user update signals, while REST remains the authoritative channel for reading state after a change [3, 4, 5]. Figure 2.1 separates these responsibilities.')
fig('system','Đi Chung System Architecture')
p('The verified configuration is local: API and Socket.IO use loopback port 4020, Firebase Auth uses 19420 and Firestore uses 18420. ADB reverse connects the Android loopback ports to the Windows host. The project identifier is dedicated to the LDPlayer demonstration. External weather and model integrations are optional; their availability is represented in results rather than assumed. Map tiles remain an Internet dependency.')
p('A future cloud deployment would replace emulator endpoints and require server credentials, HTTPS, production signing and service acceptance. Its components are architectural intentions, not evidence that a Firebase Cloud deployment has been completed.')
page();section('Backend Architecture')
p('Express routes define resource operations and delegate to business and repository modules. Authentication middleware resolves the current actor. Zod validates request shapes and constraints. Repository interfaces allow the domain services to retain consistent API responses while choosing Firestore or SQL-compatible implementations. This is an Express service architecture, not the ASP.NET layering used by the previous semester project [6].')
fig('backend','Backend Architecture')
p('Domain modules include groups, collaboration, plans, users, weather and AI execution records. Authorization is applied to ownership or active membership as appropriate. Firestore transactions coordinate records whose correctness depends on a shared precondition, such as proposal eligibility or group revision. Durable outbox records retain the intent to emit an event after the state change is committed.')
fig('pipeline','Request and Response Pipeline')
page();section('Mobile Application Architecture')
p('The mobile workspace uses React components and an application context for authentication, navigation, selected group, loading state and cached domain data. A route-name switch chooses screen components. This custom navigation structure is visible in App.tsx; it should not be described as an independently installed navigation framework. Several route names select different modes of the same component.')
fig('mobile','Mobile Application Architecture')
p('An API adapter translates UI operations into server requests. The repository also retains a mock adapter for development, but the photographed Android demo uses the API adapter and real emulator persistence. Firebase session handles are resolved to current ID tokens when sending requests. Native persistence uses SecureStore through the Firebase SDK persistence interface; browser persistence uses IndexedDB.')
p('Socket subscriptions update connection status and trigger scoped data refreshes. Map screens use a WebView-hosted Leaflet experience with destination markers and itinerary geometry. Notification selection can change the selected group and navigate to a relevant proposal, destination or detail view. Loading, error and empty states are explicit components rather than inferred successful data reads [1, 2, 5, 9].')
page();section('Database Design');sub('Database Technology')
p('Firestore represents data as documents in collections and nested subcollections [4]. The mobile application accesses business data through Express, not through unrestricted client writes. Firebase Authentication supplies user identity, while the Admin SDK performs backend reads and writes. Security Rules and server authorization therefore address different boundaries: Admin SDK access still requires explicit membership and ownership checks in application code.')
p('SQL/PGlite adapters remain for compatibility, migration and comparison tests. They do not replace the demonstrated Firestore domain configuration. Demo startup uses in-memory SQL bootstrap data for canonical seeding and imports previously exported Auth and Firestore data when available. Seed-owned catalogue records can be refreshed without overwriting operator-owned data or existing business history.')
sub('Database Collections')
table('Main Firestore Collections',['Collection / path','Purpose and important fields','Relationship / constraint'],[
('users/{uid}','Profile: name, email, avatarColor','UID corresponds to Firebase identity'),('cities; places','Destination data, coordinates, provenance','place.cityId identifies a city'),('groups/{gid}','Leader, dates, budget, currentPlanId, revision','Active member authorization'),('groups/{gid}/members','User role and membership status','Member document keyed by UID'),('groups/{gid}/invitations','Invitation recipient and state','Invitation lifecycle controlled by membership service'),('groups/{gid}/wishlist','placeId, addedBy, createdAt','Place key prevents duplicate entries'),('plans/{pid}; votes/{uid}','Proposal, electorate, choice and deadline','Frozen voting eligibility')],[.25,.36,.31])
page();sub('Data Relationships')
p('Relationships are carried through document identifiers and fields; Firestore does not enforce SQL foreign keys. The backend checks destination existence, city consistency and access to the enclosing group. Personal itineraries are stored beneath the owning user. Group plans are separate documents associated with a group, and a group field identifies the currently approved plan. This separates proposal history from the official itinerary.')
table('Firestore Document Relationships',['Parent / reference','Dependent data','Consistency rule'],[
('users/{uid}','personalItineraries; notifications','Only the owner accesses personal records'),('groups/{gid}','members; invitations; wishlist; activity; alerts','Membership is checked for each protected operation'),('plans/{pid}','votes/{uid}; embedded itinerary items','Electorate snapshot is fixed when voting opens'),('comments/{id}','groupId, placeId or planId','Comment target must be visible to the actor'),('places/{id}','Wishlist and itinerary place IDs','Source-grounded IDs; no invented destinations'),('weatherChecks','forecastVerifications; rainReports','DEMO observations remain distinguishable'),('outbox; uniqueKeys','Event intent and deduplication keys','Atomic domain writes and duplicate prevention')],[.25,.34,.33])
p('Member preferences are stored in groups/{gid}/preferences/{uid}, with categories, environmentPreference and travelStyles. Saving preferences increments the group preferencesRevision. Additional records support provider quotas, worker leases and AI execution auditing. Cursor-based pagination and composite indexes support bounded reads where implemented. Emulator correctness tests establish adapter behavior, but they are not evidence of production-scale throughput or measured network latency.')
page();section('Database Structure Diagram')
fig('database','Firestore Database Structure')
p('Figure 2.5 is a conceptual document relationship diagram. Arrows indicate application references, not database-enforced joins. For example, a wishlist record belongs to a group and identifies an existing place, while each plan includes its group context and a voting subcollection. User notifications are nested below the recipient, allowing the API to retrieve the current user\'s notification stream.')
p('Membership transitions must preserve history while changing present access. Removing a member revokes access to the group workspace. The leader must transfer leadership before leaving a group that continues to exist. Dissolution is an explicit operation. These transitions are implemented at the business boundary and verified through API journeys instead of relying on visual hiding of buttons alone.')
p('Revision checks protect editing operations against stale writes. A personal itinerary update includes its expected revision; concurrent changes can be rejected rather than silently overwriting the newer document. Voting similarly rechecks the proposal and group constraints inside a transaction. Durable notifications, activity and outbox data link collaboration effects to the persisted operation.')
p('The local emulator snapshot contains Auth identities and Firestore records. STOP exports both services and START imports the latest valid snapshot. Temporary password recovery action codes are not part of this persistence guarantee. This distinction matters when interpreting a successful data restoration test: user profiles, passwords and itineraries were retained, while an expired or restarted recovery flow must be requested again.')

chapter(3,'System Implementation');section('Technology Stack')
lock=json.loads((ROOT/'package-lock.json').read_text(encoding='utf8'))
def version(pkg):
    entries=lock.get('packages',{});return entries.get('node_modules/'+pkg,{}).get('version','See workspace manifest')
table('System Technology Stack',['Technology','Version / evidence','Implementation purpose'],[(x,version(x),y)for x,y in [('react-native','Android interface'),('react','Component rendering and state'),('expo','Native application tooling'),('typescript','Typed client and server source'),('express','REST service'),('firebase','Client authentication SDK'),('firebase-admin','Token verification and Firestore'),('socket.io','Server communication'),('socket.io-client','Client communication'),('expo-secure-store','Native session persistence'),('react-native-webview','Embedded interactive maps'),('zod','Input and output validation')]], [.27,.24,.41])
p('Versions in Table 3.1 are resolved from the committed lockfile rather than the latest documentation releases. The demonstration host ran Node.js 24.18.0; the root manifest requires Node.js 22 or later. Leaflet 1.9.4 is bundled in the map source. Firebase Authentication and Firestore are services used through their SDKs and local emulators, not independently versioned application libraries [1–6, 9, 11, 12].')
page();section('Backend Implementation');sub('Backend Structure')
fig('folders','Backend Project Structure')
p('src/index.ts starts the service and src/app.ts assembles the HTTP application. Route files cover authentication, catalogue, groups, membership, collaboration, personal itineraries, plans, weather, place feedback and system health. Firebase initialization and migration utilities live in src/firebase. Repository folders contain Firestore and SQL-compatible implementations with mapping code that preserves response contracts.')
p('Planner and recommendation modules prepare candidate destinations, derive travel facts and validate outputs. Weather modules handle provider data, missing values, quotas, forecasts and alerts. Shared utilities expose typed HTTP errors and route wrappers. This organization keeps transport parsing separate from operations whose correctness depends on group state or document ownership.')
sub('REST API Implementation')
p('All endpoints below are relative to /api. The API contract documents complete request and response shapes; Table 3.2 selects representative operations needed to follow the product workflow. Protected operations use the verified user identity rather than a client-supplied owner field.')
page();table('Selected REST API Operations',['Module','Method and endpoint','Purpose'],[
('Accounts','POST /auth/register; /auth/login','Create an account or sign in'),('Account profile','GET /auth/me; PATCH /auth/me','Read and edit the current profile'),('Recovery','POST /auth/forgot-password; /auth/change-password','Request recovery or reauthenticate for change'),('Catalogue','GET /cities; GET /places','List cities and filter destinations'),('Personal','GET/POST /personal-itineraries','List or save owned itineraries'),('Personal editing','PUT/DELETE /personal-itineraries/:id','Revision-checked edit or deletion'),('Groups','GET/POST /groups; POST /groups/join','List, create and join'),('Membership','POST /groups/:id/membership','Invite, accept, transfer, leave or dissolve'),('Collaboration','POST /groups/:id/wishlist; /comments','Add places and contribute discussion'),('Planner','POST /groups/:id/plans/generate','Generate a proposal'),('Voting','POST /plans/:id/votes','Record the eligible actor\'s choice'),('Discovery','POST /ai/recommendations','Return explained destination candidates'),('Weather','GET /groups/:id/weather','Read weather with explicit mode'),('Notifications','GET /notifications; PATCH /notifications/:id/read','Read recipient records and mark read')],[.19,.44,.29])
p('Server validation limits input sizes and rejects invalid types, unsupported identifiers and inappropriate ownership. Error responses distinguish unavailable resources, authorization failures, validation errors and stale revisions. Endpoint existence alone does not prove that every deployment dependency is configured; external services are evaluated separately.')
page();sub('Service and Business Logic')
table('Main Service Responsibilities',['Service','Business responsibility'],[
('Group membership','Maintain leader/member permissions and invitation lifecycle'),('Collaboration','Prevent duplicate wishlist entries; authorize comments and recipients'),('Personal itinerary','Enforce owner UID and expectedRevision'),('Planner','Validate constraints and create versioned proposals'),('Voting','Freeze electorate; require strict majority; preserve history'),('Weather','Represent missing data; create labelled DEMO alerts'),('Notifications / outbox','Persist notification recipients and event publication intent')],[.28,.64])
fig('workflow','Group Travel Planning Business Workflow')
p('For three eligible voters, approval requires two affirmative votes. Eligibility is captured when the proposal opens; later membership changes do not rewrite existing ballots. A proposal has a deadline and may become invalid if its base or constraints change. The official currentPlanId is updated only by the approved transition. A rain scenario may create an alternative, but it does not silently replace the existing official itinerary.')
sub('Data Access and Validation')
p('Firestore transactions re-read documents that determine authorization and consistency before committing a change. Deterministic document keys and unique-key records guard operations that would otherwise create duplicates. The API enforces ownership even when the UI offers no visible unauthorized action. Contract and emulator tests compare returned domain objects across adapters and exercise stale or concurrent operations.')
page();section('Authentication and Authorization')
p('The Firebase client SDK signs in with email and password and manages token renewal [3]. Native session data is persisted through a SecureStore-backed Firebase persistence adapter. The application keeps a session handle rather than treating a historical ID token as permanently valid. The request layer obtains the current token and retries once with forced refresh for the relevant authentication failure path.')
table('Authentication and Security Mechanisms',['Mechanism','Implemented responsibility'],[
('Firebase ID token','Backend establishes the actor through Firebase verification'),('SecureStore persistence','Native SDK state survives closing and reopening the APK'),('IndexedDB persistence','Browser SDK state survives page reload'),('Group membership checks','Protected REST actions require active membership'),('Ownership / role checks','Personal data belongs to UID; leadership operations are restricted'),('Password change','Verify current password, update identity, revoke sessions'),('Recovery requests','Do not disclose whether an arbitrary email is registered'),('Environment separation','Local emulator endpoints and HTTP demo configuration remain separate from production')],[.31,.61])
p('Changing a password requires reauthentication with the authoritative account email. Refresh tokens are revoked and the user signs in again. Reserved demonstration identities are protected against self-registration and password changes; a separate .test account was used for those acceptance checks. Credentials, recovery codes and private keys are excluded from this report.')
p('After restarting the entire Auth Emulator, a client may need to sign in again even when the exported identity has been restored. Closing only the APK while the backend remains active preserved the native session. Firebase Performance Monitoring configuration exists in the repository, but no verified Cloud Console measurements are available for this demonstration [10].')
page();section('Frontend–Backend Integration')
fig('integration','Frontend–Backend Integration Flow')
p('Adding a destination to a group wishlist illustrates the integration boundary. The user selects a real catalogue place. The API request carries the authenticated actor and place identifier. The backend validates active membership and place compatibility, persists the wishlist entry and records associated effects. The response updates the initiating client, while the event signals independent authorized clients to retrieve current state.')
p('The client displays loading and error state around asynchronous operations. A missing response is not converted into a successful local business update. On reconnect, REST reads recover authoritative group state. Events therefore complement persisted data; they are not the only copy of a vote, comment or membership change. This design also makes repeated delivery safer because a refetch reads the committed document view [5].')
p('The mobile data layer retains Mock and API adapters to support UI development. For the demonstrated acceptance journeys, API mode was used and Firestore persistence was read back after native operations. Mock scenarios and external-provider stubs are development and test mechanisms; their results are not presented as successful execution against Firebase Cloud or a commercial AI service.')
p('Contract preservation is important because the repository contains both Firestore and SQL adapters. Mapping functions retain the response shape expected by the existing mobile screens. Catalogue provenance fields accompany location data, and personal itinerary revisions accompany editable documents. The backend migration therefore does not require replacing the application\'s visible design.')
page();section('AI Implementation');sub('AI Destination Discovery')
p('Discovery accepts city, date, start time, duration, budget, activity categories, travel styles and preferred place IDs. It builds candidates from existing Firestore catalogue records and excludes destinations without matched coordinates. The model receives those candidates, group preferences and weather facts, and selects and ranks real IDs. It also chooses controlled explanation facts. This is model participation in destination selection, rather than rewriting a completed rule-based ranking. Known admission data remains distinct from planning assumptions.')
sub('AI Itinerary Planner')
p('The planner sends wishlist destinations, member preferences, budget, visit durations, travel estimates, time windows, opening constraints when known and weather facts to the model. Individually feasible visit options guide JSON generation, but do not supply a complete schedule. The model chooses destinations, order and times. Backend validation checks the combined route. Personal output is saved under its owner; a group output becomes a versioned proposal and requires voting. Only the leader generates a group proposal; members receive persisted results and Socket.IO updates.')
fig('ai','AI Recommendation and Itinerary Generation Workflow')
sub('AI Validation and Fallback')
p('The hybrid architecture retains OpenAI [7] and adds Gemini structured JSON output [13]. Backend environment variables select OPENAI, GEMINI or RULE_BASED. Keys exist only in the ignored server file apps/server/.env.ai.local, never in the APK. Schema, identifier, timing, travel, cost, weather-fact and explanation validation run before adoption. One repair attempt receives the rejected candidate and concrete constraints. Two bounded attempts, timeout, concurrency limits and sanitized status codes prevent indefinite loading. Metadata records provider, actual model, execution time and validation result. Missing keys, network failures, quota errors or invalid output produce explicitly labelled RULE_BASED fallback.')
sub('Real AI Acceptance Evidence')
p('Authenticated model listing and actual requests confirmed gemini-3.5-flash-lite on 7 December 2026. Live Discovery cases covered nature, food, low and high budgets, mixed preferences and simulated rain. Group and personal Planner API calls persisted valid two-place schedules in 3506 ms and 1609 ms respectively. These are real external model calls; local HTTP doubles are counted only as contract tests. The final native Discovery screenshot shows GEMINI and 4569 ms. Its separately labelled indoor comparison remains rule-based and is not counted as another AI result.')
p('The native Planner generated a valid two-stop schedule in 2117 ms, choosing dalat-03 before dalat-01. The leader voted on LDPlayer and an independent browser member supplied the second YES vote. Firestore confirmed APPROVED, two of three votes, and the same official plan ID. The three updated gallery captures show Discovery, the model-generated map and approved voting. Earlier captures retain their historical rule-based labels; no generated interface images are used.')
p('An invalid fixture credential caused actual Google HTTP 400 and safe fallback. Earlier six-place outputs failed timing or weather rules and were rejected. The final full run passed seven of eight real generations and both infeasibility checks: food received Gemini 3.5 HTTP 503 and fell back, despite passing earlier. That aggregate remains BLOCKED. Both feature integrations are REAL AI VERIFIED locally; this does not imply every generation succeeds. Five-device Presenter rehearsal remains blocked pending its automation source. Raw run evidence and limitations are indexed in docs/qa/REAL_AI_ACCEPTANCE.md.')
table('Real Gemini Acceptance Cases',['Scenario','Observed result','Time (ms)','Evidence scope'],[
('Nature discovery','GEMINI / VALID','2719','Latest full run'),('Food discovery','GEMINI / VALID earlier; HTTP 503 fallback later','3593 earlier','Repeatability limitation'),('Low budget','GEMINI / VALID','2823','Latest full run'),('High budget','GEMINI / VALID','3196','Latest full run'),('Mixed preferences','GEMINI / VALID','3252','Latest full run'),('Rain / indoor','GEMINI / VALID','2219','Simulated weather'),('Group Planner','GEMINI / VALID','1630','Two-place wishlist'),('Personal Planner','GEMINI / VALID','1514','Persisted itinerary'),('Infeasible Discovery','Safe empty result','2','Valid late time window'),('Infeasible Planner','HTTP 422: NO_FEASIBLE_PLAN','Not applicable','No invalid plan adopted')],[.25,.30,.13,.24])
page();section('Real-time Collaboration and Weather Integration')
fig('realtime','Real-time Multi-user Synchronization')
p('Socket.IO authenticates clients and restricts group room access to authorized members [5]. Collaboration includes wishlist changes, comments, proposal and voting updates, official itinerary changes and notification refreshes. A durable outbox records event intent alongside the business change. Reconnection and REST refresh recover the current state when an event is missed.')
p('The verified multi-user environment used account A on LDPlayer and account B in a separate browser session. It did not use five Android devices. Native and browser interaction produced a majority-approved proposal and both clients read the same official plan. This is evidence of cross-client consistency under the local test conditions, not a measurement of performance at scale.')
p('Weather adapters support provider-aware forecasts, missing data, rain windows and quota controls. WeatherAPI documentation describes one configured external API family [8]. Local demonstrations use explicitly labelled simulated weather for the rain scenario. Unknown or stale forecasts are not interpreted as clear weather. Rain reports and forecast verification have separate validation rules, and simulated checks are distinguishable from live observations.')
p('In-app notifications are persisted recipient records surfaced through the application and real-time refresh. FCM push while the application is closed is a separate integration and was not verified for this APK. Similarly, radar availability, map tile delivery and external forecast coverage depend on network and provider conditions. The demonstration makes these conditions visible instead of inventing successful provider responses.')

chapter(4,'Mobile Application');section('Application Overview')
p('The Android application presents Vietnamese screens for discovery, personal planning and collaborative travel. Bottom navigation exposes the main workspaces, while contextual buttons open group, place, plan and account views. Map views use a full-screen layout. The report preserves the actual interface in all screenshots and uses English figure labels to explain the academic presentation.')
fig('navigation','Mobile Application Navigation Hierarchy')
p('The route registry contains 41 named routes. Inspection of the rendering switch identifies 29 top-level screen component families: shared components provide modes such as login/register, create/join group, profile/edit profile and weather/hourly/providers. These counts describe different measures. The 41-route browser sweep verifies route rendering; it is not a claim that 41 independent native screens were exhaustively accepted.')
p('Figures 4.2–4.8 contain genuine ADB captures from the running Android APK. The manifest identifies route or mode, device and capture method. Recommendation results and personal-editor subviews are not counted as additional top-level screen families.')
section('Application Navigation and Screenshots')
p('The galleries follow accounts, discovery, planning and collaboration. Screenshots retain their portrait aspect ratio and Vietnamese interface. Intentional placeholders indicate unavailable destination photographs. Weather verification and alert views retain their genuine no-data state rather than inventing observations.')
# Gallery pages are generated from the verified native manifest.
manifest=json.loads((R/'capture_manifest.json').read_text(encoding='utf8')) if (R/'capture_manifest.json').exists() else []
selected=[x for x in manifest if x.get('review')=='ACCEPT']
order='login register forgotPassword home profile editProfile discover filters map placeDetail recommendationsSetup recommendationsResult personal personalEditor aiSetup timeline itineraryMap planItem groups createGroup joinGroup dashboard members invite groupPreferences wishlist proposal vote history activity weather providers alerts rainReport verification notifications budget changePassword settings help'.split()
selected.sort(key=lambda x:order.index(x['route']) if x['route'] in order else 999)
gallery_titles=['Authentication, Home and Profile Screens','Destination Discovery and Recommendation Screens','Personal and Group Itinerary Screens','Group Formation and Membership Screens','Collaboration and Voting Screens','Weather and Notification Screens','Account, Support and Budget Screens']
for start in range(0,len(selected),6):
    if start:page()
    raw(r'\begin{figure}[!ht]\centering')
    for i,x in enumerate(selected[start:start+6]):
        raw(r'\begin{minipage}[t]{.31\linewidth}\centering\includegraphics[width=\linewidth,height=.335\textheight,keepaspectratio]{assets/screenshots/'+x['file']+r'}\\[3pt]{\footnotesize '+esc(x['label'])+r'}\end{minipage}'+(r'\hfill' if i%3!=2 else r'\par\vspace{12pt}'))
    raw(r'\caption{'+gallery_titles[start//6]+r'}\end{figure}')
page();section('Application Screens');sub('Authentication and Account Screens')
p('Login establishes a Firebase session for a registered user. Registration collects a display name, email and password. Password recovery submits a request without revealing whether an arbitrary address exists. In the emulator, the request generates an action code but no real message is delivered to a mailbox. The application does not include a separately verified native email-reset completion screen; the report therefore does not invent one.')
p('The profile view presents the authenticated account and provides access to editing, password change, settings and help. Editing changes the display name and avatar color. Password change requires the current password and confirmation of a different new password, then directs the user to sign in again. These actions were exercised with a separate test identity so that the three prepared demonstration accounts remained unchanged.')
sub('Home and Destination Discovery Screens')
p('Home introduces personal and group journeys and provides shortcuts to maps and planning. Discovery selects Da Lat or Vung Tau, searches place names and applies activity or environment filters. Place details explain source quality, unknown visitor information and group contribution actions. Map markers are restricted to matched coordinates; an explicit message accounts for Vung Tau destinations that remain visible in the list but are not mapped.')
p('The verified catalogue has 80 visible Da Lat records and 40 visible Vung Tau records. Twenty-three Vung Tau records have matched OpenStreetMap coordinates; seventeen remain unverified. A bounding-box centre is not necessarily an entrance. The map labels and source statements prevent the visual precision of a marker from being mistaken for verified accessibility, admission cost or operating conditions [9].')
page();sub('AI and Personal Itinerary Screens')
p('Destination recommendation setup accepts the travel window, per-person budget and interests. Results present the recommendation source, candidate destinations and explanations. RULE_BASED appears explicitly when the commercial provider is unavailable. Users can inspect recommendations on the map and carry selected destinations into a planning workflow. Setup and result are distinct states within the recommendation experience, not two additional top-level route families.')
p('The itinerary planner works from the group\'s dates, budget and desired places. Its output is presented as a timeline and an itinerary map. The group proposal remains subject to voting. A personal itinerary instead belongs to its creator and supports saving, reopening, reordering or replacing destinations and adjusting durations. The native acceptance exercise edited a saved itinerary and read it back from Firestore after a complete system restart.')
sub('Group Management Screens')
p('My Groups lists the current user\'s trips. Create Group defines the city, date, daily window, budget and mode. A group dashboard brings together members, wishlist, official plan and pending proposals. Invitation actions target an existing account and require acceptance by the recipient. Membership views expose leader-only transfer and removal actions; confirmation is required before disruptive transitions such as leaving or dissolution.')
p('Preferences belong to a user within a group. A member selects categories, travel styles and environment preference, then saves them for recommendation input. These preferences do not grant authority to change the official itinerary. Group-specific permissions remain enforced at the backend even if a client attempts an action outside the visible screen controls.')
page();sub('Collaboration and Voting Screens')
p('The wishlist is a shared set of destination choices. Comments attach discussion to an appropriate place or proposal so that decisions can be reviewed in context. Proposal views explain engine source, estimated schedule and voting state. History preserves earlier versions, and comparison helps users inspect time, destination and cost differences without silently replacing the official plan.')
p('Voting records one eligible user\'s decision under the proposal\'s captured electorate. The interface shows progress toward the strict-majority threshold. Approval updates the official itinerary and creates notification effects for the relevant recipients. Proposal deadlines and changed constraints can prevent an old option from being adopted; the demonstration guide therefore instructs presenters to generate a fresh proposal.')
sub('Weather and Notification Screens')
p('Weather overview presents forecast context and uncertainty. Hourly views expose the daily sequence; provider views explain which sources contributed data. Radar shows available past frames, while rain-report and verification views support observations and evaluation. Local rain examples are labelled DEMO. Missing forecasts are not shown as a confirmed absence of rain, and weather information is not a safety guarantee.')
p('Notifications identify invitations, collaboration changes and planning outcomes. Selecting a record marks it read and navigates according to its entity context. Notification detail is used when the event has no more specific destination. These screens demonstrate in-app communication; they do not establish background FCM delivery.')
sub('Profile and Settings Screens')
p('Settings identifies the API connection and offers local demonstration account switching where enabled. Help explains the intended workflow and limitations of AI and weather information. The photographed build uses the API environment, while mock-mode controls remain developer tools. The interface is not redesigned for the report, and the original Vietnamese content is preserved.')

chapter(5,'Results and Conclusion');section('Project Results')
fig('results','Summary of Mobile Application, Backend and Database Results')
p('The project integrates an installable Android application, an Express service and Firebase-based local data management. Users can discover places, prepare personal schedules, collaborate through group wishlists and discussion, and approve a group itinerary through voting. The recommendation and planner workflows produce explained rule-based output when no external model key is available. Weather scenarios and in-app notifications connect planning to changing conditions.')
p('The acceptance artifact is APK version 1.0.0, version code 1, with embedded JavaScript and arm64-v8a and x86_64 libraries. It was installed and opened on LDPlayer 9 running Android 9. ADB reverse was tested for the API and Auth Emulator rather than assuming the network configuration of a different Android emulator. The local launcher checks services before opening the application.')
p('The source baseline is release/final-sprint at fdcfc4557b6b07e854e13cb4c4561295f5ab988d, followed by the AI integration working-tree changes tested on 7 December 2026. The current APK SHA-256 is prefix d059e08edcf1ec0e; the full digest is recorded in REPORT_QA.json. Historical screenshots and baseline QA evidence remain identifiable; the three AI gallery replacements use the current APK. Local acceptance does not imply production or five-device approval.')
page();section('System Testing and Evaluation')
table('Summary of Testing Results',['Category','Environment','Result','Status'],[
('Server unit tests','Node.js / TypeScript','112 passed; 56 emulator tests run separately','PASS'),('Mobile unit tests','Node.js / TypeScript','87 passed','PASS'),('Firestore tests','Dedicated test emulator','48 passed','PASS'),('Firebase Auth tests','Dedicated test emulator','8 passed','PASS'),('Business API journeys','Local demo API / Firestore','8 passed','PASS'),('Route rendering','Browser / real local API','41 routes rendered','PASS'),('Native acceptance','LDPlayer / final APK','Main workflow evidence','PASS, scoped'),('Type checks','Mobile and server','Completed without errors','PASS'),('Persistence rehearsal','STOP then START','Identity, groups and edited personal data retained','PASS'),('Runtime logs','Captured Android Logcat','No crash in captured scope','PASS, scoped')],[.23,.24,.28,.17])
p('The automated total is 255 passed unit and emulator tests: 112 server, 87 mobile, 48 Firestore and 8 Auth. Route rendering, HTTP journeys, four OpenAI contract checks and eight Discovery contract checks are reported separately. Fifty-six emulator tests skipped in the ordinary server command were executed in dedicated environments and are not counted twice. Both TypeScript workspaces passed after the AI changes. Provider doubles never count as real-AI acceptance.')
p('Native checks include account operations, maps, recommendation generation, planning, persistence and group workflows. Independent LDPlayer and browser clients exercised invitation acceptance, majority approval and shared official-plan visibility. This supports the demonstrated collaboration behavior. It does not establish five-device Android rehearsal, exhaustive operation of every control on 41 routes, statistical model accuracy or production load capacity.')
page();table('Course Requirement Evaluation',['Requirement','Implementation evidence','Evaluation'],[
('At least 20 screens','41 route states; 29 top-level screen component families; native galleries','PASS for source inventory; native coverage scoped'),('Firebase main database','Firestore catalogue/core and emulator persistence','PASS local; Cloud NOT VERIFIED'),('Firebase Authentication','SDK sessions, verified tokens and native account checks','PASS local'),('Bidirectional real time','Socket.IO rooms, membership checks and independent clients','PASS local'),('Queries, paging and caching','Repository cursors, indexes and catalogue caching','PARTIAL: no scale benchmark'),('Firebase Performance Monitoring','Native configuration; no Console trace acceptance','NOT VERIFIED'),('Two AI-powered features','Discovery and Planner with provider integration and validated fallback','PASS local: real Gemini for both features'),('Android application','Release-variant APK on LDPlayer Android 9','PASS local'),('Presentation, 10–15 slides','Required by course PDF; outside report artifact','NOT VERIFIED')],[.26,.43,.23])
p('The official requirements PDF is titled Advanced Mobile Programming: Project Requirements. It requires Firebase as the main database, a real-time topic, at least twenty screens, performance optimization and monitoring, two AI-related features and a presentation. It does not print a course code. CSW434 is retained from the project assignment and repository identity; it should be confirmed against the course registration before submission.')
section('Limitations and Future Work');sub('Limitations')
p('The verified system is a local demonstration rather than a production deployment. Firebase Cloud, production HTTPS, production signing and FCM acceptance are not established. Real Gemini execution is verified for both features, but strict validation still rejects some schedules, particularly earlier larger-wishlist trials. External weather, map tiles and photographs depend on network providers; some visitor information and coordinates remain unverified. The group re-selection loading issue discovered during historical report capture has been fixed in the AI APK, with 87 mobile regression tests passing. Five-device Presenter Mode is still unverified.')
page();sub('Future Work')
p('A production-oriented continuation should deploy a protected HTTPS backend and a dedicated Firebase Cloud project, apply least-privilege credentials, verify indexes and rules, and measure actual Firebase Performance traces. Authentication, notifications and data restoration should be accepted again against that deployment. Additional physical Android devices would broaden compatibility evidence beyond the demonstrated emulator configuration.')
p('Following successful real-AI execution, a larger repeatable dataset should evaluate model quality and multi-stop reliability. This should separate provider validity, grounding, constraint satisfaction and user usefulness. Optimization can incorporate verified entrances, opening hours, admission costs and realistic travel times. Additional cities require the same provenance discipline as the existing catalogue. Free-tier availability and quota must be checked for the presenting account rather than inferred from model listing.')
p('Weather development should distinguish forecast coverage from verified observations and evaluate alerts against later outcomes. Background push notifications, clearer offline behavior and robust recovery from interrupted requests are practical improvements. These are future tasks; their inclusion here does not imply that the current demonstration has already passed production acceptance.')
section('Conclusion')
p('Đi Chung demonstrates a mobile solution for organizing personal and collaborative day trips. The application brings destination discovery, explained recommendations, itinerary editing and group decisions into a shared workflow. React Native and Expo provide the Android client, while Express, Firebase Authentication and Firestore support identity, business rules and persisted data. Socket.IO connects independent clients to changes in the same group workspace.')
p('The implemented planning process preserves the distinction between candidate proposals and approved itineraries. Members contribute preferences and destinations, review options and vote under explicit eligibility rules. Weather information adds context while retaining uncertainty and identifying simulated examples. The demonstrated recommendation and planner services remain useful through rule-based generation when an external model is unavailable.')
p('The project result is supported by automated tests, native Android evidence, cross-client collaboration and a complete emulator stop/start rehearsal. Its practical value is the coordination of a small group\'s choices and schedule with persistent records and transparent decisions. Remaining work concerns cloud deployment, broader AI quality evaluation, production monitoring, wider device testing and better verified destination information. The local demonstration provides a concrete foundation for those improvements without claiming that they have already been completed.')
page();raw(r'\chapter*{References}\addcontentsline{toc}{chapter}{References}')
refs=[('React Native','Introduction','https://reactnative.dev/docs/getting-started'),('Expo','Expo Documentation','https://docs.expo.dev/'),('Firebase','Firebase Authentication','https://firebase.google.com/docs/auth'),('Firebase','Cloud Firestore','https://firebase.google.com/docs/firestore'),('Socket.IO','Introduction — Socket.IO v4','https://socket.io/docs/v4/'),('Express','Express — Node.js Web Application Framework','https://expressjs.com/'),('OpenAI','API Documentation','https://platform.openai.com/docs/overview'),('WeatherAPI.com','Weather API Documentation','https://www.weatherapi.com/docs/'),('Leaflet','Leaflet API Reference (1.9.4)','https://leafletjs.com/reference-1.9.4.html'),('Firebase','Firebase Performance Monitoring','https://firebase.google.com/docs/perf-mon'),('Microsoft','TypeScript Documentation','https://www.typescriptlang.org/docs/'),('Node.js','Node.js Documentation','https://nodejs.org/api/'),('Google','Gemini Structured Outputs','https://aistudio.google.com/docs/structured-output')]
raw(r'\begin{enumerate}')
for author,title,url in refs:raw(r'\item '+esc(author+'. '+title+'. [Online]. Available: ')+r'\url{'+url+r'}. Accessed: 7 December 2026.')
raw(r'\end{enumerate}')
(R/'references.json').write_text(json.dumps(refs,indent=2),encoding='utf8')
# Expand the compact wishlist/comments shorthand into two complete API paths.
parts=[fragment.replace(esc('POST /groups/:id/wishlist; /comments'),esc('POST /groups/:id/wishlist; POST /groups/:id/comments')) for fragment in parts]
(R/'chapters').mkdir(exist_ok=True);(R/'chapters/report.tex').write_text(''.join(parts),encoding='utf8')
main=r'''\documentclass[12pt,a4paper,oneside]{report}
\usepackage[margin=25.4mm]{geometry}
\usepackage{fontspec}
\setmainfont{Latin Modern Roman}
\usepackage{graphicx}
\usepackage{hyperref}
\hypersetup{hidelinks,pdftitle={CSW434 — Đi Chung Project Report},pdfauthor={Vũ Đức Tùng; Lê Triết Huân}}
\setlength{\parindent}{1.5em}
\setlength{\parskip}{4pt}
\setlength{\tabcolsep}{4pt}
\setcounter{tocdepth}{2}
\setcounter{secnumdepth}{2}
\sloppy
\begin{document}
\begin{titlepage}\centering
\vspace*{12mm}
{\bfseries EASTERN INTERNATIONAL UNIVERSITY\par}\vspace{9mm}
{SOFTWARE ENGINEERING\par}\vspace{9mm}
\includegraphics[width=42mm]{assets/eiu-logo.png}\par\vspace{8mm}
{ADVANCED MOBILE PROGRAMMING\par}\vspace{17mm}
{\Large\bfseries Đi Chung\par}\vspace{7mm}
{\Large\bfseries Smart Group Travel Planning Mobile Application\par}\vspace{16mm}
{Software Engineering Project Report\par}\vspace{24mm}
\begin{tabular}{ll}
Student 1: & Vũ Đức Tùng — 2331200132\\[4pt]
Student 2: & Lê Triết Huân — 2331200030\\[4pt]
Lecturer(s): & [LECTURER NAME — TO BE CONFIRMED]\\[4pt]
Submission Date: & [SUBMISSION DATE — TO BE CONFIRMED]\\[4pt]
Course Code: & CSW434
\end{tabular}
\end{titlepage}
\pagenumbering{roman}
\chapter*{Abstract}\addcontentsline{toc}{chapter}{Abstract}
Planning a group trip involves reconciling destination preferences, limited time and different budgets. Decisions are often distributed across messages, while weather changes can make an agreed schedule less suitable. These difficulties motivate a shared mobile workspace in which travelers can discover places, prepare itineraries and make transparent group decisions.

Đi Chung is a smart group travel planning application implemented with React Native and Expo, an Express backend, Firebase Authentication and Firestore-based data management. The application supports destination discovery for Da Lat and Vung Tau, personal itinerary editing, group wishlists, discussion and versioned itinerary proposals. Members vote on proposals before an official itinerary is adopted. Socket.IO distributes update signals so that independent clients can retrieve consistent persisted state.

Two AI workflows provide destination recommendations and itinerary planning from preferences, budget, timing and weather context. Real Gemini requests select and rank known destinations and generate structured schedules. Backend validation checks business constraints, with bounded repair and an explicitly labelled rule-based fallback. Both features were verified on the local API and Android; a Gemini proposal was approved across independent clients. Weather examples retain missing-data distinctions and simulated-condition labels.

The delivered Android APK was tested on LDPlayer with local Firebase emulators and a separate browser client for collaboration. Evidence includes 255 passing unit and emulator tests, API journeys, a historical 41-route browser rendering sweep and new native AI checks. Emulator export and import preserved accounts and saved itinerary data across restart. Cloud deployment, production monitoring, statistical AI quality evaluation and five-device Presenter rehearsal remain outside the verified scope.
\clearpage
\tableofcontents
\clearpage
\pagenumbering{arabic}
\input{chapters/report.tex}
\end{document}
'''
(R/'main.tex').write_text(main,encoding='utf8')
print('Generated LaTeX,',len(selected),'reviewed native screenshots,',len(graphs),'vector diagrams')
