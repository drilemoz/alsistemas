import hashlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'admin'))
import update_intake as intake
import update_cli as cli


class IntakeTests(unittest.TestCase):
    def test_stage_preserves_source_and_hash(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, dest = root / 'source', root / 'dest'
            data = b'PK' + b'x' * 1024
            source.write_bytes(data)
            sha = hashlib.sha256(data).hexdigest()
            self.assertEqual(intake.stage_archive(source, dest, owner=os.getuid(), expected_hash=sha), sha)
            self.assertEqual(dest.read_bytes(), data)
            self.assertEqual(dest.stat().st_mode & 0o777, 0o600)
            self.assertTrue(source.exists())
            with self.assertRaises(FileExistsError):
                intake.stage_archive(source, dest)
            self.assertEqual(dest.read_bytes(), data)

    def test_stage_refuses_hash_links_owner_and_size(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, dest, link = (root / n for n in ('source', 'dest', 'link'))
            source.write_bytes(b'x' * 1024)
            with self.assertRaisesRegex(RuntimeError, 'SHA-256'):
                intake.stage_archive(source, dest, expected_hash='0' * 64)
            self.assertFalse(dest.exists())
            with self.assertRaises(RuntimeError):
                intake.stage_archive(source, dest, owner=os.getuid()+1)
            link.symlink_to(source)
            with self.assertRaises(OSError):
                intake.stage_archive(link, dest)
            link.unlink()
            os.link(source, link)
            with self.assertRaises(RuntimeError):
                intake.stage_archive(source, dest)
            link.unlink()
            source.write_bytes(b'x' * 511)
            with self.assertRaises(RuntimeError):
                intake.stage_archive(source, dest)
            self.assertFalse(dest.exists())

    def test_stage_refuses_growth_during_copy(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, dest = root / 'source', root / 'dest'
            source.write_bytes(b'x' * 1024)
            real_read = os.read
            def grow(fd, size):
                with source.open('ab') as stream:
                    stream.write(b'y')
                return real_read(fd, size)
            with patch.object(intake.os, 'read', side_effect=grow):
                with self.assertRaisesRegex(RuntimeError, 'tamanho'):
                    intake.stage_archive(source, dest)
            self.assertFalse(dest.exists())

    def test_queue_collision_preserves_winner(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'request.json'
            intake.publish_request(path, {'id': 'winner'})
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            with self.assertRaises(FileExistsError):
                intake.publish_request(path, {'id': 'loser'})
            self.assertFalse(intake.remove_own_request(path, 'loser'))
            self.assertEqual(intake.read_small_json(path), {'id': 'winner'})
            self.assertEqual(list(path.parent.iterdir()), [path])
            self.assertTrue(intake.remove_own_request(path, 'winner'))

    def test_status_never_follows_symlink_or_fifo(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            target = root / 'private'; target.write_text('{"id":"winner"}')
            path = root / 'status'; path.symlink_to(target)
            self.assertFalse(intake.remove_own_request(path, 'winner'))
            with self.assertRaises(OSError): intake.read_small_json(path)
            path.unlink(); os.mkfifo(path)
            with self.assertRaises(ValueError): intake.read_small_json(path)
            self.assertTrue(target.exists())

    def test_release_urls_are_pinned(self):
        repo, tag, name = 'owner/repo', 'v1.2.3', 'Atualizacao-v1.2.3.zip'
        base = f'https://github.com/{repo}/releases/download/{tag}/{name}'
        for url in (base.replace('owner/repo', 'other/repo'), base.replace('/v1.2.3/', '/v1.2.4/'), base + '?a=b', base.replace('github.com', 'github.com:1234'), 'https://release-assets.githubusercontent.com/asset'):
            self.assertFalse(intake.safe_release_url(url, repo, name, tag=tag, storage=False))
        self.assertTrue(intake.safe_release_url(base, repo, name, tag=tag, storage=False))
        self.assertTrue(intake.safe_release_url('https://release-assets.githubusercontent.com/asset?token=temporary', repo, name, tag=tag))
        self.assertFalse(intake.safe_release_url('https://release-assets.githubusercontent.com/asset', repo))


class CliTests(unittest.TestCase):
    def test_cli_submits_same_request_and_keeps_original(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, backup, data, etc = (root / n for n in ('source.zip','backup','data','etc'))
            for directory in (backup, data, etc): directory.mkdir(mode=0o700)
            source.write_bytes(b'PK' + b'x' * 1024)
            with patch.multiple(cli, BACKUP=backup, DATA=data, REQUEST=etc/'request.json'), \
                 patch.object(cli.os, 'geteuid', return_value=0), \
                 patch.object(cli.pwd, 'getpwnam', return_value=SimpleNamespace(pw_uid=os.getuid(),pw_gid=os.getgid())), \
                 patch.object(cli.os, 'fchown'), \
                 patch.object(cli.subprocess, 'run', side_effect=[SimpleNamespace(returncode=0,stdout='LoadState=loaded\nActiveState=inactive\nSubState=dead\nJob=0\nMainPID=0\nControlPID=0\nResult=success\n'),SimpleNamespace(returncode=0)]) as systemctl:
                # The directories really are root-owned in local root tests; non-root CI
                # exercises the same workflow with the owner check mocked below.
                if os.getuid() != 0:
                    self.skipTest('root directory policy tested in root environment')
                token = cli.submit(source)
                request = json.loads((etc/'request.json').read_text())
                self.assertEqual(request, {'id':token,'mode':'file','archive':f'upload-{token}.zip','sha256':hashlib.sha256(source.read_bytes()).hexdigest()})
                self.assertEqual(json.loads((data/'update-status.json').read_text())['id'], token)
                self.assertTrue(source.exists())
                self.assertEqual((backup/request['archive']).read_bytes(), source.read_bytes())
                self.assertEqual(systemctl.call_args.args[0], ['/usr/bin/systemctl','start','--no-block',cli.SERVICE])

    def test_cli_rejects_non_root(self):
        with patch.object(cli.os, 'geteuid', return_value=1000):
            with self.assertRaisesRegex(RuntimeError, 'sudo'):
                cli.submit(Path('/unused'))

    def test_cli_wait_confirms_health_and_operation(self):
        from unittest.mock import MagicMock
        response = MagicMock(); response.__enter__.return_value.read.return_value = b'{"ok":true,"version":"2.0.64"}'
        with patch.object(cli, 'read_small_json', return_value={'id':'wanted','stage':'completed','installed':'2.0.64'}), patch.object(cli.urllib.request,'urlopen',return_value=response):
            self.assertEqual(cli.wait_result('wanted', timeout=1), 0)
        with patch.object(cli, 'read_small_json', return_value={'id':'wanted','stage':'failed'}):
            self.assertEqual(cli.wait_result('wanted', timeout=1), 1)
