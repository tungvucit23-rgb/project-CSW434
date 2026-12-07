"""Run a small native login/identity probe before a full rehearsal. Uses only local demo accounts."""
import argparse,json,sys
from android import Device,OUTPUT

if __name__=='__main__':
 sys.stdout.reconfigure(encoding='utf-8')
 parser=argparse.ArgumentParser();parser.add_argument('--serial',required=True);parser.add_argument('--actor',type=int,required=True);args=parser.parse_args()
 account=json.loads((OUTPUT/'accounts.json').read_text(encoding='utf-8-sig'))[args.actor]
 device=Device({'serial':args.serial,'name':'probe-'+str(args.actor)})
 device.launch()
 tree=device.wait(lambda t:device.find('screen-home',t)is not None or device.find('screen-login',t)is not None,70,'login or home')
 if device.find('screen-login',tree)is not None:
  device.input('Email',account['email']);device.input('Mật khẩu',account['password'])
  device.tap('Đăng nhập');device.wait_text('screen-home',timeout=65)
 device.navigate('profile');device.wait_text(account['email']);device.screenshot('identity-probe')
 print('NATIVE_LOGIN_AND_IDENTITY_PASS',account['uid'],flush=True)
