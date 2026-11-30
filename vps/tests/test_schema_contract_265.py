"""Versioned migration contract; PHP subprocess tests use a fake database, never MariaDB."""
import hashlib
import json
import shutil
import subprocess
import unittest
import zipfile
from unittest.mock import patch
import test_project_schema_253 as fixtures
import project_maintenance as p


class SchemaContractTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.SchemaUpdateTests()
        self.f.setUp()
        self.addCleanup(self.f.doCleanups)

    def package(self, *, revision=75, min_php='8.3.0', contract='self-contained-v1', minimum=37, missing=None, legacy=False):
        self.f.package(revision)
        with zipfile.ZipFile(self.f.archive) as z:
            files = {name: z.read(name) for name in z.namelist()}
        manifest = json.loads(files.pop('release.json'))
        policy = {'mode': 'cumulative', 'min_from': minimum}
        if not legacy:
            policy['contract'] = contract
        manifest.update(min_php=min_php, schema_migration=policy)
        key = 'app/schema_migrations.php'
        for name, body in [('igua_schema_revision', 'return $db->rev;'), ('igua_migrate_schema', f'$db->rev={revision};'), ('igua_verify_schema', 'return true;')]:
            if name != missing:
                files[key] += f' function {name}($db) {{ {body} }}'.encode()
        for d in manifest['files']:
            if d['path'] == key:
                d.update(size=len(files[key]), sha256=hashlib.sha256(files[key]).hexdigest())
        with zipfile.ZipFile(self.f.archive, 'w') as z:
            z.writestr('release.json', json.dumps(manifest))
            for key, value in files.items():
                z.writestr(key, value)

    def job(self, root, name, output=None, **kw):
        if name == 'runtime':
            self.f.calls.append(name)
            return '8.4.24'
        if name == 'migrate-contract-v1':
            self.f.calls.append(name)
            self.f.revision = 75
            return '75'
        return self.f.job(root, name, output)

    def test_future_revision_uses_independent_contract_and_records_runtime(self):
        self.package()
        with patch.object(p, 'php_job', side_effect=self.job):
            result = self.f.deploy()
        self.assertEqual(self.f.calls, ['runtime', 'probe', 'maintenance-on', 'dump', 'migrate-contract-v1', 'probe', 'maintenance-off'])
        self.assertEqual((result['schemaFrom'], result['schemaTo']), (37, 75))
        self.assertEqual((result['minPhp'], result['runtimePhp']), ('8.3.0', '8.4.24'))
        metadata = json.loads((self.f.backups / result['backup'] / 'metadata.json').read_text())
        self.assertEqual(metadata['migrationPolicy']['contract'], 'self-contained-v1')
        self.assertEqual(metadata['runtimePhp'], '8.4.24')
        self.assertTrue(result['databaseBackup'])
        self.assertFalse(self.f.maintenance)

    def test_incompatible_php_stops_before_backup(self):
        self.package(min_php='8.5.0')
        with patch.object(p, 'php_job', side_effect=self.job), self.assertRaisesRegex(p.ProjectError, 'exige PHP 8.5.0'):
            self.f.deploy()
        self.assertEqual(self.f.calls, ['runtime'])
        self.assertFalse(self.f.backups.exists())
        self.assertEqual((self.f.root / 'VERSION').read_text(), '1.0.154')

    def test_invalid_runtime_stops_before_backup(self):
        self.package()
        with patch.object(p, 'php_job', return_value='8.4 nonsense'), self.assertRaisesRegex(p.ProjectError, 'PHP CLI não reconhecida'):
            self.f.deploy()
        self.assertFalse(self.f.backups.exists())

    def test_missing_hooks_rejected_before_execution(self):
        for hook in ('igua_schema_revision', 'igua_migrate_schema', 'igua_verify_schema'):
            with self.subTest(hook=hook):
                self.package(missing=hook)
                with patch.object(p, 'php_job') as job, self.assertRaisesRegex(p.ProjectError, hook):
                    self.f.deploy()
                job.assert_not_called()
                self.assertFalse(self.f.backups.exists())

    def test_unknown_contract_and_invalid_php_rejected(self):
        for kwargs in ({'contract':'future-v2'}, {'contract':None}, {'min_php':'8.3'}, {'min_php':'8.0.9'}, {'min_php':8.3}, {'min_php':'08.3.0'}, {'min_php':'8.3.0-dev'}):
            with self.subTest(kwargs=kwargs):
                self.package(**kwargs)
                with self.assertRaisesRegex(p.ProjectError, 'Manifesto'):
                    p.validate_archive(self.f.archive)

    def test_new_php_requirement_legacy_policy(self):
        self.package(legacy=True, min_php='8.5.0')
        self.assertEqual(p.validate_archive(self.f.archive)['migrationPolicy'], {'mode':'cumulative','min_from':37})
        with patch.object(p, 'php_job', side_effect=self.job), self.assertRaisesRegex(p.ProjectError, 'exige PHP'):
            self.f.deploy()
        self.assertEqual(self.f.calls, ['runtime'])

    def test_verifier_failure_preserves_recovery(self):
        self.package()
        def fail(root, name, output=None, **kw):
            if name == 'migrate-contract-v1':
                raise p.ProjectError('verificação estrutural do pacote falhou')
            return self.job(root, name, output, **kw)
        with patch.object(p, 'php_job', side_effect=fail), self.assertRaisesRegex(p.ProjectError, 'Recuperação assistida'):
            self.f.deploy()
        self.assertTrue(self.f.maintenance)
        self.assertTrue((self.f.backups / 'schema-recovery.json').is_file())
        self.assertEqual(len(list(self.f.backups.glob('code-*/database.sql'))), 1)

    @unittest.skipUnless(shutil.which('php'), 'PHP CLI indisponível')
    def test_php_contract_without_legacy_modules_or_schema38_query(self):
        app = self.f.root / 'app'
        (app / 'bootstrap.php').write_text('<?php function db(){return (object)["rev"=>37];}')
        # No legacy dependencies or query method. Even revision 38 must use the package hook.
        for rev in (38, 75):
            for hook, expected in [('',7), ('function igua_verify_schema($db){return false;}',8), ('function igua_verify_schema($db){$db->rev=1; return true;}',5), ('function igua_verify_schema($db){return true;}',0)]:
                with self.subTest(rev=rev, expected=expected):
                    (app / 'schema_migrations.php').write_text(f'<?php const IGUA_SCHEMA_REVISION={rev}; function igua_schema_revision($db){{return $db->rev;}} function igua_migrate_schema($db){{$db->rev={rev};}} '+hook)
                    run = subprocess.run(['php', '--', str(self.f.root), 'migrate-contract-v1'], input=p.PHP_JOB.encode(), capture_output=True, timeout=10)
                    self.assertEqual(run.returncode, expected, run.stderr)
                    if not expected:
                        self.assertEqual(run.stdout, str(rev).encode())

    @unittest.skipUnless(shutil.which('php'), 'PHP CLI indisponível')
    def test_runtime_probe_does_not_load_portal(self):
        (self.f.root / 'app' / 'bootstrap.php').write_text('<?php exit(99);')
        run = subprocess.run(['php', '--', str(self.f.root), 'runtime'], input=p.PHP_JOB.encode(), capture_output=True, timeout=10)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertGreaterEqual(p.php_version_tuple(run.stdout.decode()), (8, 1, 0))
