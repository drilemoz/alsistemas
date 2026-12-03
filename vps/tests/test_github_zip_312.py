import io, sys, tempfile, unittest, zipfile, stat
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'/'vault'))
from github_zip import read_source

class SourceZipTests(unittest.TestCase):
    def run_zip(self, entries, strip=False):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'source.zip'
            with zipfile.ZipFile(p,'w') as z:
                for n,v in entries: z.writestr(n,v)
            return read_source(p,strip)
    def test_root_and_ignored(self):
        r=self.run_zip([('repo/VERSION','1.0'),('repo/node_modules/x','ignored'),('repo/.env.example','safe')],True)
        self.assertEqual([f['path'] for f in r['files']],['VERSION','.env.example'])
        self.assertEqual(r['ignored'],['node_modules/x'])
    def test_traversal_secret_conflict_and_links(self):
        for entries in [[('../bad','x')],[('.env','secret')],[('a','x'),('a/b','x')],[('x.key','secret')]]:
            with self.subTest(entries=entries), self.assertRaises(ValueError): self.run_zip(entries)
        link=zipfile.ZipInfo('link');link.create_system=3;link.external_attr=(stat.S_IFLNK|0o777)<<16
        with self.assertRaises(ValueError): self.run_zip([(link,'/etc/passwd')])

    def test_parser_available_in_staged_core(self):
        from importlib.util import spec_from_file_location, module_from_spec
        vps=Path(__file__).resolve().parents[1]
        spec=spec_from_file_location('core_switch_312',vps/'admin'/'core_switch.py')
        mod=module_from_spec(spec);spec.loader.exec_module(mod)
        with tempfile.TemporaryDirectory() as d, patch.object(mod,'install_core_dependencies') as dependency_step:
            staged=mod.stage_core(vps,Path(d))
            dependency_step.assert_called_once()
            self.assertTrue((staged/'src'/'vault'/'github_zip.py').is_file())
