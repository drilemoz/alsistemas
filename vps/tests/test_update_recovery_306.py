import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import update_intake as u
import helper


def systemd(active='inactive',job='0',pid='0'):
    return lambda *a,**k: SimpleNamespace(returncode=0,stdout=f'LoadState=loaded\nActiveState={active}\nSubState=dead\nJob={job}\nMainPID={pid}\nControlPID=0\nResult=success\n')


@unittest.skipUnless(os.getuid()==0,'root ownership policy')
class OrphanTests(unittest.TestCase):
    def test_old_precommit_closed_newer_and_committed_not_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); data=root/'data';data.mkdir(); request=root/'request.json';token='a'*24
            u.publish_request(request,{'id':token,'mode':'github'})
            u.write_control(request,token,'queued')
            (data/'update-status.json').write_text(json.dumps({'id':token,'stage':'queued'}))
            stamp=request.stat().st_mtime
            with u.control_gate(request):
                with self.assertRaises(u.UpdateBusy):u.prepare_submission(request,data,systemd(),nullcontext,now=stamp+29)
                with self.assertRaises(u.UpdateBusy):u.prepare_submission(request,data,systemd(job='22'),nullcontext,now=stamp+60)
                def busy():raise u.UpdateBusy('lock ocupado')
                with self.assertRaises(u.UpdateBusy):u.prepare_submission(request,data,systemd(),busy,now=stamp+60)
                u.write_control(request,token,'committed')
                with self.assertRaises(u.UpdateBusy):u.prepare_submission(request,data,systemd(),nullcontext,now=stamp+60)
                self.assertTrue(request.exists())
                u.write_control(request,token,'queued')
                with patch('pwd.getpwnam',return_value=SimpleNamespace(pw_uid=os.getuid(),pw_gid=os.getgid())):
                    self.assertTrue(u.prepare_submission(request,data,systemd(),nullcontext,now=stamp+60))
                self.assertFalse(request.exists());self.assertEqual(u.read_small_json(data/'update-status.json')['stage'],'cancelled')
                self.assertFalse(u.prepare_submission(request,data,systemd(),nullcontext,now=stamp+61))
    def test_queued_marker_transitions_to_preparing(self):
        with tempfile.TemporaryDirectory() as tmp:
            request=Path(tmp)/'request.json';token='b'*24
            u.publish_request(request,{'id':token,'mode':'github'});u.write_control(request,token,'queued');u.checkpoint(request,token)
            self.assertEqual(u.private_state(u.control_path(request))['phase'],'preparing')
    def test_status_without_root_request_requires_manual_review(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);request=root/'request.json';(root/'update-status.json').write_text(json.dumps({'id':'c'*24,'stage':'queued'}))
            with self.assertRaises(u.UpdateBusy):u.prepare_submission(request,root,systemd(),nullcontext)

class DriverTests(unittest.TestCase):
    def test_rejects_arbitrary_arguments_and_status_does_not_start(self):
        calls=[]
        def run(args,**kwargs):
            calls.append(args);return SimpleNamespace(returncode=0,stdout='LoadState=loaded\nActiveState=activating\nSubState=start\nResult=success\nExecMainStatus=0\n')
        with self.assertRaises(helper.TaskError):helper.mongo_driver_task({'action':'mongo_driver_install','package':'bad'},run)
        self.assertTrue(helper.mongo_driver_task({'action':'mongo_driver_status'},run)['busy'])
        with self.assertRaises(helper.TaskError):helper.mongo_driver_task({'action':'mongo_driver_install'},run)
        self.assertEqual(len(calls),2);self.assertTrue(all(c[:2]==['/usr/bin/systemctl','show'] for c in calls))
    @unittest.skipUnless(os.getuid()==0,'root ownership policy')
    def test_fixed_worker_and_no_overwrite_manual_install(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);calls=[]
            def run(args,**kw):
                calls.append(args);return SimpleNamespace(returncode=0,stdout='LoadState=not-found\nActiveState=inactive\nSubState=dead\n')
            real=Path.is_file
            with patch.object(helper,'MONGO_DRIVER_DIR',root),patch.object(Path,'is_file',lambda p:True if str(p)=='/usr/bin/npm' else real(p)):
                self.assertTrue(helper.mongo_driver_task({'action':'mongo_driver_install'},run)['started'])
                command=calls[-1];self.assertEqual(command[0],'/usr/bin/systemd-run');self.assertIn('--property=ProtectSystem=strict',command);self.assertIn('--ignore-scripts',command[-1]);self.assertIn('mongodb@6',command[-1]);self.assertIn('--registry=https://registry.npmjs.org',command[-1]);self.assertIn('--property=NoNewPrivileges=yes',command)
                (root/'package.json').write_text('{}')
                with self.assertRaisesRegex(helper.TaskError,'anterior'):helper.mongo_driver_task({'action':'mongo_driver_install'},run)

class DriverConfigRegressionTests(unittest.TestCase):
    def test_npm_uses_distinct_configuration_paths(self):
        source=Path(helper.__file__).read_text()
        self.assertIn('--userconfig=/opt/alsistemas-mongo-driver/.alsistemas-npm-userconfig',source)
        self.assertIn('--globalconfig=/opt/alsistemas-mongo-driver/.alsistemas-npm-globalconfig',source)
        self.assertNotIn('--userconfig=/dev/null --globalconfig=/dev/null',source)

    def test_failed_driver_reports_only_fixed_diagnosis(self):
        def run(args, **kwargs):
            if args[0].endswith('systemctl'):
                return SimpleNamespace(returncode=0,stdout='LoadState=loaded\nActiveState=failed\nSubState=failed\nResult=exit-code\nExecMainStatus=1\n')
            self.assertTrue(args[0].endswith('journalctl'))
            return SimpleNamespace(returncode=0,stdout='double-loading config /dev/null; SECRET-DO-NOT-RETURN')
        state=helper.mongo_driver_task({'action':'mongo_driver_status'},run)
        self.assertIn('Conflito',state['diagnostic'])
        self.assertNotIn('SECRET',str(state))
