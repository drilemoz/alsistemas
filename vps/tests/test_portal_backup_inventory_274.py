import hashlib
import json
import os
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).parents[1] / 'admin'))
import project_maintenance as pm

class PortalBackupInventoryTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'backups'
        self.root.mkdir(mode=0o700)
        self.ident = 'code-20261130T121212Z-abcdef12'
        self.folder = self.root / self.ident
        self.folder.mkdir(mode=0o700)
        self.code = self.folder / 'VERSION'
        self.code.write_bytes(b'1.0.0')
        self.sql = self.folder / 'database.sql'
        self.sql.write_bytes(b'SQL fixture')
        digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
        self.meta = {'project': 'iguatamaonline', 'integritySchema': 1, 'entries': [{'path':'VERSION','existed':True,'sha256':digest(self.code)}], 'database': {'file':'database.sql','bytes':self.sql.stat().st_size,'sha256':digest(self.sql)}}
        self.save()

    def save(self):
        (self.folder / 'metadata.json').write_text(json.dumps(self.meta))

    def test_inventory_and_real_hashes(self):
        data = pm.portal_backup_inventory(self.root)
        self.assertEqual(data['total'], 1)
        self.assertEqual(data['listedBytes'], 16)
        self.assertEqual(data['backups'][0]['integrity'], 'unchecked')
        self.assertEqual(pm.portal_backup_inventory(self.root,self.ident)['integrity'], 'verified')

    def test_tampering(self):
        self.sql.write_bytes(b'X' * self.sql.stat().st_size)
        self.assertEqual(pm.portal_backup_inventory(self.root,self.ident)['integrity'], 'mismatch')

    def test_legacy(self):
        self.meta.pop('integritySchema')
        self.meta['entries'][0].pop('sha256')
        self.save()
        self.assertEqual(pm.portal_backup_inventory(self.root,self.ident)['integrity'], 'legacy')

    def test_recovery_and_missing(self):
        self.code.unlink()
        (self.root / 'code-recovery.json').touch()
        data = pm.portal_backup_inventory(self.root)
        self.assertTrue(data['recoveryPending'])
        self.assertEqual(data['backups'][0]['integrity'], 'incomplete')

    def test_symlink_parent_and_invalid_id(self):
        (self.folder / 'app').symlink_to(self.root, target_is_directory=True)
        self.meta['entries'][0]['path'] = 'app/VERSION'
        self.save()
        self.assertEqual(pm.portal_backup_inventory(self.root,self.ident)['integrity'], 'incomplete')
        with self.assertRaises(pm.ProjectError): pm.portal_backup_inventory(self.root, '../anything')

    def test_limit_no_hash(self):
        with patch.object(pm, 'PORTAL_VERIFY_LIMIT', 1), patch.object(pm, 'backup_digest', side_effect=AssertionError):
            self.assertEqual(pm.portal_backup_inventory(self.root,self.ident)['integrity'], 'limit')

    def test_absent_root_read_only(self):
        target = self.root / 'absent'
        self.assertEqual(pm.portal_backup_inventory(target)['total'],0)
        self.assertFalse(target.exists())

    def test_manifest_invalid(self):
        self.meta['entries'].append(self.meta['entries'][0])
        self.save()
        self.assertEqual(pm.portal_backup_inventory(self.root)['backups'][0]['integrity'],'invalid')
