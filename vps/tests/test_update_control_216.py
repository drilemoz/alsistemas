import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from contextlib import nullcontext
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import update_intake as u


def systemd(active='inactive', job='0', pid='0'):
    return lambda *args, **kwargs: SimpleNamespace(returncode=0,stdout=f'LoadState=loaded\nActiveState={active}\nSubState=dead\nJob={job}\nMainPID={pid}\nControlPID=0\nResult=success\n')


class ControlTests(unittest.TestCase):
    def test_service_is_not_idle_when_queued_or_running(self):
        self.assertTrue(u.service_state(systemd())['idle'])
        self.assertFalse(u.service_state(systemd(job='77'))['idle'])
        self.assertFalse(u.service_state(systemd('activating',pid='123'))['idle'])
        with self.assertRaises(RuntimeError): u.service_state(lambda *a,**k: SimpleNamespace(returncode=1,stdout=''))

    def test_cancel_boundary_and_stale_request(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(u.os,'fstat',wraps=os.fstat):
            if os.getuid()!=0: self.skipTest('Root ownership policy; root test environment required.')
            root=Path(tmp); request=root/'request.json'; data=root/'data'; data.mkdir()
            token='a'*24
            u.publish_request(request,{'id':token,'mode':'github'})
            u.checkpoint(request,token)
            active=systemd('activating',pid='123')
            self.assertTrue(u.control_status(request,data,active)['canCancel'])
            with self.assertRaises(RuntimeError): u.cancel_update(request,data,root,'b'*24,active)
            self.assertTrue(u.cancel_update(request,data,root,token,active)['pending'])
            with self.assertRaises(u.UpdateCancelled): u.checkpoint(request,token,commit=True)
            self.assertTrue(request.exists())
            with patch('pwd.getpwnam',return_value=SimpleNamespace(pw_uid=0,pw_gid=0)):
                self.assertFalse(u.cancel_update(request,data,root,token,systemd(),lock_factory=nullcontext)['pending'])
            self.assertFalse(request.exists())
            self.assertEqual(u.read_small_json(data/'update-status.json')['stage'],'cancelled')
            self.assertFalse(u.control_status(request,data,systemd())['orphan'])
            token='c'*24; u.publish_request(request,{'id':token,'mode':'github'})
            u.checkpoint(request,token,commit=True)
            self.assertFalse(u.control_status(request,data,active)['canCancel'])
            self.assertFalse(u.control_status(request,data,systemd())['canCancel'])
            with self.assertRaises(RuntimeError): u.cancel_update(request,data,root,token,systemd(),lock_factory=nullcontext)
            self.assertTrue(request.exists())

    def test_legacy_orphan_requires_idle_and_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            if os.getuid()!=0: self.skipTest('Root ownership policy; root test environment required.')
            root=Path(tmp); request=root/'request.json'; token='d'*24
            u.publish_request(request,{'id':token,'mode':'github'})
            self.assertFalse(u.control_status(request,root,systemd(job='99'))['canCancel'])
            self.assertTrue(u.control_status(request,root,systemd())['canCancel'])
            def busy(): raise u.UpdateBusy('busy')
            with self.assertRaises(u.UpdateBusy): u.cancel_update(request,root,root,token,systemd(),lock_factory=busy)
            self.assertTrue(request.exists())
