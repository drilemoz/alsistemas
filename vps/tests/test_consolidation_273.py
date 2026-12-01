import os
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'admin'))
import update_intake as intake
import updater
import project_updater
import update_history


class ConsolidationTests(unittest.TestCase):
    def test_real_flock_rejects_concurrent_fd_and_releases_after_exception(self):
        with tempfile.TemporaryDirectory() as tmp:
            # Real flock, temporary directory; simulate root ownership only on non-root CI.
            real_fstat = os.fstat
            def as_root(fd):
                st = real_fstat(fd)
                return SimpleNamespace(st_uid=0, st_mode=st.st_mode, st_nlink=st.st_nlink)
            with patch.object(intake.os, 'fstat', side_effect=as_root):
                with self.assertRaisesRegex(ValueError, 'abort'):
                    with intake.deployment_lock(Path(tmp)):
                        with self.assertRaises(intake.UpdateBusy):
                            with intake.deployment_lock(Path(tmp)):
                                self.fail('second execution must not enter')
                        raise ValueError('abort')
                with intake.deployment_lock(Path(tmp)):
                    self.assertTrue((Path(tmp) / 'deployment.lock').is_file())

    def test_lock_refuses_symlink_and_insecure_permissions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            target = root / 'target'; target.write_text('keep')
            link = root / 'deployment.lock'; link.symlink_to(target)
            # Unsafe link must fail whether or not CI owns the root-only directory.
            with self.assertRaises((OSError, RuntimeError)):
                with intake.deployment_lock(root): self.fail('unsafe lock')
            self.assertEqual(target.read_text(), 'keep')
            root.chmod(0o755)
            with self.assertRaises(RuntimeError):
                with intake.deployment_lock(root): self.fail('unsafe directory')

    def test_capacity_combines_requirements_on_same_filesystem(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data, backup, code = (root / n for n in ('data', 'backup', 'code'))
            for folder in (data, backup, code): folder.mkdir()
            (data / 'data').write_bytes(b'x' * 200)
            (code / 'code').write_bytes(b'y' * 300)
            reserve = 128 * 1024 * 1024
            with patch.multiple(updater, DATA=data, BACKUP=backup, TARGET=code):
                with patch.object(updater.shutil, 'disk_usage', return_value=SimpleNamespace(free=reserve + 1599)):
                    with self.assertRaisesRegex(RuntimeError, 'Espaço insuficiente'):
                        updater.ensure_capacity(500)
                with patch.object(updater.shutil, 'disk_usage', return_value=SimpleNamespace(free=reserve + 1600)):
                    updater.ensure_capacity(500)

    def test_core_worker_conflict_does_not_invoke_installer(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch.multiple(updater, DATA=root, BACKUP=root / 'b', REQUEST=root / 'request'), \
                 patch.object(updater, 'deployment_lock', side_effect=intake.UpdateBusy('Outra atualização ou restauração está em andamento.')), \
                 patch.object(updater, 'status') as status, patch.object(updater, 'apply') as apply:
                with self.assertRaises(SystemExit): updater.main()
                apply.assert_not_called()
                self.assertEqual(status.call_args.args[0], 'failed')
                self.assertIn('Outra atualização', status.call_args.args[1])

    def test_project_worker_conflict_does_not_deploy(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            token = 'b' * 24
            req = root / 'request.json'
            req.write_text(json.dumps({'id': token, 'name': 'iguatamaonline', 'mode': 'github', 'repo': 'owner/repo'}))
            req.chmod(0o600)
            real_stat = Path.stat
            def fake_stat(path, *args, **kwargs):
                st = real_stat(path, *args, **kwargs)
                return SimpleNamespace(st_uid=0, st_mode=st.st_mode) if path == req else st
            with patch.object(Path, 'stat', fake_stat), patch.object(project_updater.os, 'geteuid', return_value=0), \
                 patch.multiple(project_updater, REQUEST=req, BACKUP_ROOT=root), \
                 patch.object(project_updater, 'deployment_lock', side_effect=intake.UpdateBusy('Outra atualização ou restauração está em andamento.')), \
                 patch.object(project_updater, 'status') as status, patch.object(project_updater, 'github_download') as download, \
                 patch.object(project_updater, 'deploy_archive') as deploy:
                with self.assertRaises(intake.UpdateBusy): project_updater.main()
                download.assert_not_called(); deploy.assert_not_called()
                self.assertEqual(status.call_args.args[1], 'failed')
                self.assertIn('Outra atualização', status.call_args.args[2])
                self.assertFalse(req.exists())

    def test_conflict_reason_is_structured(self):
        self.assertEqual(update_history.reason_code('validating', 'Outra atualização ou restauração está em andamento.'), 'concurrency')

if __name__ == '__main__': unittest.main()
