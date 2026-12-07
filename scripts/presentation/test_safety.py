"""Offline controller safety tests. These never count as native rehearsal acceptance."""
import threading,time,unittest
from unittest.mock import Mock,patch
from engine import Engine,Stopped
from android import Device

def engine():
 e=Engine.__new__(Engine);e.state={'current':0,'context':{},'scenes':{},'mode':'PRESENTER','status':'READY'}
 e.stopped=False;e.paused=False;e.deadline=None;e.worker=None;e.lock=threading.RLock()
 e.save=Mock();e.event=Mock();e.flags=Mock();e.scenarios=[{'id':str(i+1).zfill(2)}for i in range(10)]
 return e

class ControllerSafety(unittest.TestCase):
 def test_committed_write_is_not_dispatched_again(self):
  e=engine();d=Mock();e.write('vote',d,'Đồng ý',lambda:True)
  d.tap.assert_not_called()
 def test_uncertain_write_is_fenced_on_retry(self):
  e=engine();d=Mock();d.last_write_dispatched=True
  d.tap.side_effect=TimeoutError('ADB reply lost after tap')
  with self.assertRaises(TimeoutError):e.write('create',d,'Tạo chuyến đi',lambda:False)
  self.assertEqual(e.state['context']['writes']['create'],'DISPATCHED')
  with self.assertRaisesRegex(RuntimeError,'Uncertain UI write'):e.write('create',d,'Tạo chuyến đi',lambda:False)
  self.assertEqual(d.tap.call_count,1)
 def test_missing_selector_does_not_fence_an_undispatched_write(self):
  e=engine();d=Mock();d.last_write_dispatched=False;d.tap.side_effect=RuntimeError('selector absent')
  with self.assertRaises(RuntimeError):e.write('invite',d,'Gửi lời mời',lambda:False)
  self.assertNotIn('invite',e.state['context']['writes'])
 def test_reconciliation_closes_unknown_write_without_another_tap(self):
  e=engine();e.state['context']['writes']={'create':'DISPATCHED'};d=Mock()
  e.write('create',d,'Tạo chuyến đi',lambda:True);d.tap.assert_not_called()
 def test_pause_prevents_new_adb_actions(self):
  e=engine();e.paused=True;d=Device({'serial':'fixture-not-a-device','name':'offline'},e)
  with patch('android.subprocess.check_output',return_value=b'ok')as command:
   thread=threading.Thread(target=lambda:d.command('shell','input','tap',1,1));thread.start();time.sleep(.08)
   command.assert_not_called();e.paused=False;thread.join(2);self.assertFalse(thread.is_alive());command.assert_called_once()
 def test_emergency_stop_blocks_dispatch_but_allows_diagnostics(self):
  e=engine();e.stopped=True;d=Device({'serial':'fixture-not-a-device','name':'offline'},e)
  with patch('android.subprocess.check_output',side_effect=[b'device',b'Service package: found'])as command:
   with self.assertRaises(Stopped):d.command('shell','input','tap',1,1)
   command.assert_not_called();self.assertTrue(d.health())
 def test_skip_is_not_pass(self):
  e=engine();e.control('skip',{'reason':'Presenter override'})
  self.assertEqual(e.state['scenes']['01']['status'],'SKIPPED');self.assertEqual(e.state['current'],1)
 def test_reset_requires_explicit_confirmation(self):
  e=engine()
  with self.assertRaisesRegex(RuntimeError,'confirmation'):e.control('reset',{})
  self.assertIsNone(e.worker)
 def test_repeated_pause_does_not_lose_running_state(self):
  e=engine();e.state['status']='RUNNING';e.control('pause',{});e.control('pause',{});e.control('resume',{})
  self.assertFalse(e.paused);self.assertEqual(e.state['status'],'RUNNING')
 def test_resume_without_pause_preserves_failure_checkpoint(self):
  e=engine();e.state['status']='FAIL';e.control('resume',{})
  self.assertEqual(e.state['status'],'FAIL')
 def test_stop_from_idle_or_failure_is_visible_without_deleting_context(self):
  e=engine();e.state['status']='FAIL';e.state['context']={'groupId':'owned-fixture'}
  e.control('stop',{})
  self.assertTrue(e.stopped);self.assertEqual(e.state['status'],'STOPPED');self.assertEqual(e.state['context']['groupId'],'owned-fixture')
 def test_failed_preflight_cannot_start_native_scene_dispatch(self):
  e=engine();e.devices=[Mock(),Mock(),Mock()];e.state['preflightPassed']=False
  with self.assertRaisesRegex(RuntimeError,'preflight'):e.control('start',{})
  self.assertIsNone(e.worker)
 def test_reset_keeps_weather_preview_and_unsigned_guest_at_login(self):
  e=engine();e.state['mode']='AUTO';e.state['context']={'groupId':'owned-live','previewGroupId':'member-d-preview'}
  e.api=Mock(side_effect=[{'group':{'name':'[LIVE] local rehearsal'}},None])
  e.devices=[Mock()for _ in range(3)]
  for i,d in enumerate(e.devices):d.info={};d.find.return_value=None if i<2 else object()
  e.reset()
  self.assertEqual(e.state['context']['previewGroupId'],'member-d-preview')
  self.assertNotIn('groupId',e.state['context'])
  self.assertEqual(e.state['mode'],'PRESENTER')
  for d in e.devices[:2]:d.navigate.assert_called_once_with('home')
  for d in e.devices[2:]:d.navigate.assert_not_called()
 def test_all_parallel_failures_are_consumed(self):
  e=engine();e.devices=[1,2,3];completed=[]
  def task(index,device):
   completed.append(device)
   if index==0:raise RuntimeError('Device failed')
  with self.assertRaises(RuntimeError):e.parallel(task)
  self.assertEqual(set(completed),{1,2,3})

if __name__=='__main__':unittest.main(verbosity=2)
