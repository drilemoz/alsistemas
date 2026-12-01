import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'admin'))
import update_history as h

class HistoryTests(TestCase):
    def setUp(self):
        self.folder = TemporaryDirectory(); self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        self.owner = patch.object(h.pwd, 'getpwnam', return_value=SimpleNamespace(pw_uid=0,pw_gid=0)); self.owner.start(); self.addCleanup(self.owner.stop)
        self.chown = patch.object(h.os, 'fchown'); self.chown.start(); self.addCleanup(self.chown.stop)
    def record(self, stage, op='a'*24, target='al-sistemas-vps', **extra):
        h.record(self.root, target, {'id':op,'stage':stage,'time':'2026-11-30T19:00:00+00:00',**extra})
    def rows(self, target='al-sistemas-vps'):
        return h.read_records(self.root / h.FILES[target])
    def test_retains_previous_and_deduplicates_download(self):
        self.record('downloading', mode='github', target='al-sistemas-vps')
        self.record('downloading', percent=50)
        self.record('backup', backupState='creating', backupSnapshot='pre-update-20261130T190000Z-42')
        self.record('installing', backupState='ready')
        self.record('completed', installed='2.0.70')
        self.record('validating', op='b'*24)
        rows=self.rows(); self.assertEqual(len(rows),2)
        self.assertEqual([s['stage'] for s in rows[1]['steps']],['downloading','backup','installing','completed'])
        self.assertEqual(rows[1]['backupState'],'ready')
        self.assertEqual(rows[1]['mode'],'github')
    def test_failure_recovery_and_redaction(self):
        self.record('installing', installedBefore='2.0.69', candidateVersion='2.0.70')
        self.record('rolling_back', recovery='attempted')
        self.record('failed', failedStage='installing', recovery='confirmed', message='SHA-256 divergiu password=SECRET', installerStderrTail='SECRET', errorType='RuntimeError')
        row=self.rows()[0]; self.assertEqual(row['reasonCode'],'integrity'); self.assertEqual(row['failedStage'],'installing'); self.assertEqual(row['recovery'],'confirmed'); self.assertEqual(row['targetVersion'],'2.0.70')
        self.assertNotIn('SECRET',(self.root / h.FILES['al-sistemas-vps']).read_text())
    def test_project_success_normalized(self):
        h.record(self.root,'iguatamaonline',{'operationId':'b'*24,'stage':'complete','updatedAt':'2026-11-30T19:00:00+00:00','result':{'backup':'code-20261130T190000Z-abcdef12','previousVersion':'1.0.160','version':'1.0.161','databaseBackup':True},'schemaFrom':38,'schemaTo':39})
        row=self.rows('iguatamaonline')[0]; self.assertEqual(row['stage'],'completed'); self.assertTrue(row['databaseBackup']); self.assertEqual(row['backupSnapshot'],'code-20261130T190000Z-abcdef12'); self.assertEqual(row['installed'],'1.0.161'); self.assertEqual(self.rows(),[])
    def test_retention_and_mode(self):
        for i in range(35): self.record('validating',op=f'{i:024x}')
        self.assertEqual(len(self.rows()),30); self.assertEqual(self.rows()[0]['operationId'],f'{34:024x}'); self.assertEqual((self.root / h.FILES['al-sistemas-vps']).stat().st_mode & 0o777,0o600)
    def test_symlink_and_corruption_do_not_block_worker(self):
        path=self.root / h.FILES['al-sistemas-vps']; outside=self.root/'outside'; outside.write_text('private'); path.symlink_to(outside)
        with patch('sys.stderr') as err: h.record_safely(self.root,'al-sistemas-vps',{'id':'a'*24,'stage':'failed','time':'2026-11-30T19:00:00+00:00'}); self.assertTrue(err.write.called)
        self.assertEqual(outside.read_text(),'private'); path.unlink(); path.write_text('broken')
        with patch('sys.stderr'): h.record_safely(self.root,'al-sistemas-vps',{'id':'a'*24,'stage':'failed','time':'2026-11-30T19:00:00+00:00'})
        self.assertEqual(path.read_text(),'broken')
