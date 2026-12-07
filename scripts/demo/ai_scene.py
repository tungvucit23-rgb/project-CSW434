"""Native real-AI scene. Run on the leader only; DEMO_SERIAL selects the device."""
import sys,time,json
from pathlib import Path
from android_check import tap,dump,command,serial
scene=sys.argv[1] if len(sys.argv)>1 else 'discovery'
out=Path(__file__).resolve().parents[2]/'artifacts/ai';out.mkdir(exist_ok=True)
if scene=='planner':
    tap('Chuyến đi của tôi');tap('AI Gemini Demo',5);tap('Tạo lịch thông minh',5)
    tap('Tạo phương án để nhóm biểu quyết',16)
elif scene=='discovery':
    tap('Khám phá địa điểm');tap('Find My Perfect Trip');tap('Tìm gợi ý phù hợp',18)
else:raise RuntimeError('Expected discovery or planner')
deadline=time.monotonic()+75
while time.monotonic()<deadline:
    tree=dump('ai-'+scene+'-final')
    text=' '.join(n.get('text','') for n in tree.iter('node'))
    if 'GEMINI' in text or 'OPENAI' in text:
        file=out/(serial+'-'+scene+'.png')
        command('shell','screencap','-p','/sdcard/ai-scene.png');command('pull','/sdcard/ai-scene.png',file)
        print('REAL_NATIVE_AI_PASS '+scene+' '+str(file),flush=True);break
    # Loading must finish, and RULE_BASED must remain distinguishable from model success.
    if 'RULE_BASED' in text and ((scene=='planner' and 'Phương án ·' in text) or (scene=='discovery' and 'gợi ý được tạo' in text.lower())):
        raise RuntimeError('BLOCKED: backend used labelled RULE_BASED fallback')
    time.sleep(2)
else:raise RuntimeError('BLOCKED: AI scene exceeded 75 seconds')
