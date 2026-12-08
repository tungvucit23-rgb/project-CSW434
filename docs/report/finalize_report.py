from pathlib import Path
import json,shutil,zipfile,re,hashlib
import pymupdf as fitz
from PIL import Image,ImageDraw
R=Path(__file__).resolve().parent
target=R.parents[1]/'artifacts/report';target.mkdir(parents=True,exist_ok=True)
pdf=R/'output/main.pdf'
doc=fitz.open(pdf)
assert 20<=len(doc)<=30,f'Page budget failed: {len(doc)}'
manifest=json.loads((R/'capture_manifest.json').read_text(encoding='utf8'))
tex=(R/'chapters/report.tex').read_text(encoding='utf8')
included=set(re.findall(r'assets/screenshots/([^}]+)',tex))
images=[x for x in manifest if x.get('review')=='ACCEPT'and x['file']in included]
assert {x['file']for x in images}==included,'Referenced native captures require completed visual review'
lines=['# Real Android Screenshot Manifest','','APK 1.0.0 / code 1. ADB screenshots from LDPlayer 9, Android 9. Vietnamese UI retained. No generated UI images.','','| File | Screen | Route / mode | Device | APK | Method | Status |','|---|---|---|---|---|---|---|']
for x in images:lines.append('| '+' | '.join([x['file'],x['label'],x['route'],x['device'],x['apk'],x['method'],'PASS visual review'])+' |')
(R/'SCREENSHOT_MANIFEST.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
pages=target/'pages';pages.mkdir(exist_ok=True)
for stale in pages.glob('page-*.png'):
    if int(stale.stem.split('-')[-1])>len(doc):stale.unlink()
for stale in target.glob('review-*.png'):
    if int(stale.stem.split('-')[-1])>(len(doc)+8)//9:stale.unlink()
summary=[]
for i,p in enumerate(doc):
    text=p.get_text();assert len(text.strip())>10,f'Blank page {i+1}'
    assert not re.search(r'\?\?',text),f'Unresolved reference {i+1}'
    p.get_pixmap(matrix=fitz.Matrix(1.2,1.2)).save(pages/f'page-{i+1:02d}.png')
    summary.append(dict(page=i+1,characters=len(text),size=list(p.rect),images=len(p.get_images())))
for offset in range(0,len(doc),9):
    sheet=Image.new('RGB',(1050,1530),'white');draw=ImageDraw.Draw(sheet)
    for j in range(min(9,len(doc)-offset)):
        im=Image.open(pages/f'page-{offset+j+1:02d}.png');im.thumbnail((332,470));x=(j%3)*350;y=(j//3)*510
        sheet.paste(im,(x,y));draw.text((x+10,y+477),f'Physical page {offset+j+1}',fill='black')
    sheet.save(target/f'review-{offset//9+1}.png')
text='\n'.join(p.get_text()for p in doc)
(target/'report-text.txt').write_text(text,encoding='utf8')
tex=(R/'chapters/report.tex').read_text(encoding='utf8')
qa=dict(pages=len(doc),chapters=5,androidScreenshots=len(images),routeNames=41,topLevelScreenFamilies=29,diagrams=12,tables=tex.count('\\begin{table}'),references=len(json.loads((R/'references.json').read_text(encoding='utf8'))),apk='1.0.0 (1)',apkSha256='d059e08edcf1ec0e15df0838cfc62d4feed10756e41e4daad20979ab37cd546c',sourceBaseline='fdcfc4557b6b07e854e13cb4c4561295f5ab988d',sourceStatus='Baseline plus AI integration working tree tested 2026-12-07',realAi='VERIFIED: local API, one LDPlayer and browser approval; five-device BLOCKED',missing=['Lecturer name','Official submission date'],checks={'pageBudget':'PASS','noBlankPages':'PASS','noUnresolvedReferences':'PASS','visualReview':'PENDING'},pageDetails=summary)
(target/'REPORT_QA.json').write_text(json.dumps(qa,indent=2),encoding='utf8')
rich_path=R.parents[1]/'artifacts/demo-rich/acceptance.json'
if rich_path.exists():
    rich=json.loads(rich_path.read_text(encoding='utf8'))
    qa.update(apkSha256=rich['apkSha256'],sourceBaseline=rich['baselineCommit'],sourceStatus='DEMO_RICH tested 2026-12-08',realAi=rich['ai']['status'],allAlternativesReal=rich['ai'].get('featureVerification',{}).get('allAlternativesReal',False),richAcceptance=rich['acceptance'],richDurationSeconds=rich['durationSeconds'],richCorpus={'accounts':rich['accounts']['dataset'],'ratings':rich['reviews'],'comments':rich['comments']})
    (target/'REPORT_QA.json').write_text(json.dumps(qa,indent=2),encoding='utf8')
review=R/'VISUAL_REVIEW.json'
if review.exists():
    evidence=json.loads(review.read_text(encoding='utf8'))
    if evidence.get('pdfSha256')==hashlib.sha256(pdf.read_bytes()).hexdigest():
        qa['checks']['visualReview']='PASS'
        qa['checks']['coverMetadata']='BLOCKED: lecturer and official submission date required'
        (target/'REPORT_QA.json').write_text(json.dumps(qa,indent=2),encoding='utf8')
shutil.copy2(pdf,target/'CSW434-DiChung-Report.pdf')
with zipfile.ZipFile(target/'CSW434-DiChung-Report-Source.zip','w',zipfile.ZIP_DEFLATED)as z:
    for p in R.rglob('*'):
        if p.is_file() and not any(x in p.relative_to(R).parts for x in ['output','__pycache__']):z.write(p,'docs/report/'+p.relative_to(R).as_posix())
print(json.dumps({k:v for k,v in qa.items()if k!='pageDetails'},indent=2))
