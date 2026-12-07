import subprocess,os,re,time,json,sys
from pathlib import Path
import xml.etree.ElementTree as ET
root=Path(__file__).resolve().parents[2]
out=root/'artifacts/demo/native'
out.mkdir(parents=True,exist_ok=True)
adb=Path(os.environ.get('LDPLAYER_HOME','C:/LDPlayer/LDPlayer9'))/'adb.exe'
serial=os.environ.get('DEMO_SERIAL','emulator-5554')
def command(*args):
    return subprocess.check_output([str(adb),'-s',serial,*map(str,args)],stderr=subprocess.STDOUT)
def dump(name='screen'):
    for attempt in range(3):
        result=command('shell','uiautomator','dump','/sdcard/dichung-qa.xml')
        if b'null root' not in result: break
        time.sleep(1)
    raw=command('shell','cat','/sdcard/dichung-qa.xml')
    (out/(name+'.xml')).write_bytes(raw)
    return ET.fromstring(raw)
def tap(label,scrolls=0):
    for attempt in range(scrolls+1):
        tree=dump()
        for attribute in ('content-desc','text'):
            for node in tree.iter('node'):
                if node.get(attribute)!=label: continue
                x,y,x2,y2=map(int,re.findall(r'\d+',node.get('bounds')))
                width,height=map(int,re.findall(r'\d+',tree.find('node').get('bounds'))[2:])
                nav_labels=('Tổng quan','Chuyến đi của tôi','Khám phá địa điểm','Lịch trình chung','Thời tiết & radar')
                navigation=label in nav_labels
                has_nav=any(n.get('content-desc') in nav_labels for n in tree.iter('node'))
                safe_bottom=height-150 if has_nav else height-30
                if x2>x and y2>y and 60<y<height-30 and (navigation or y2<safe_bottom):
                    command('shell','input','tap',(x+x2)//2,(y+y2)//2)
                    time.sleep(1)
                    return
        if attempt<scrolls: command('shell','input','swipe','540','1450','540','500','450')
    raise RuntimeError('Missing visible control '+label)
def fill(label,value):
    tap(label)
    command('shell','input','keyevent','123')
    command('shell','input','keyevent',*(['67']*128))
    command('shell','input','text',value.replace(' ','%s'))
    command('shell','input','keyevent','4')
    time.sleep(0.5)
if __name__=='__main__':
    action=sys.argv[1]
    if action=='dump':
        tree=dump(sys.argv[2] if len(sys.argv)>2 else 'screen')
        print('\n'.join(str((n.get('text'),n.get('content-desc'),n.get('bounds'))) for n in tree.iter('node') if n.get('text') or n.get('content-desc')))
    elif action=='tap':tap(sys.argv[2],int(sys.argv[3]) if len(sys.argv)>3 else 0)
    elif action=='fill':fill(sys.argv[2],sys.argv[3])
    elif action=='scroll':command('shell','input','swipe','540','1450','540','500','450')
    elif action=='back':command('shell','input','keyevent','4')
    elif action=='shot':
        command('shell','screencap','-p','/sdcard/dichung.png')
        command('pull','/sdcard/dichung.png',out/(sys.argv[2]+'.png'))
    else:raise RuntimeError('Unknown QA command')
