import importlib.util, json, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
VPS=Path(__file__).parents[1]
spec=importlib.util.spec_from_file_location('core_dependencies_315',VPS/'admin/core_switch.py')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
class CoreDependenciesTests(unittest.TestCase):
    def test_lock_matches_package_and_contains_integrities(self):
        pkg=json.loads((VPS/'package.json').read_text());lock=json.loads((VPS/'package-lock.json').read_text())
        self.assertEqual(pkg['dependencies'],lock['packages']['']['dependencies'])
        self.assertEqual(pkg['dependencies']['mongodb'],lock['packages']['node_modules/mongodb']['version'])
        for name,entry in lock['packages'].items():
            if name:self.assertTrue(entry['integrity'].startswith('sha512-'));self.assertTrue(entry['resolved'].startswith('https://registry.npmjs.org/'))
    def test_stage_uses_locked_install_and_load_check_before_activation(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);stage=root/'stage';stage.mkdir();(stage/'package.json').write_bytes((VPS/'package.json').read_bytes());real=Path.is_file
            with patch.object(Path,'is_file',lambda p: True if str(p)=='/usr/bin/npm' else real(p)),patch.object(mod.subprocess,'run',return_value=SimpleNamespace(returncode=0)) as run:
                mod.install_core_dependencies(stage,VPS)
                self.assertEqual(run.call_count,2);cmd=run.call_args_list[0].args[0];self.assertEqual(cmd[:2],['/usr/bin/npm','ci']);self.assertIn('--ignore-scripts',cmd);self.assertIn('--no-bin-links',cmd);self.assertNotEqual(next(x.split('=',1)[1] for x in cmd if x.startswith('--userconfig=')),next(x.split('=',1)[1] for x in cmd if x.startswith('--globalconfig=')));self.assertIn('MongoClient',run.call_args_list[1].args[0][-1]);self.assertTrue((stage/'package-lock.json').is_file())
    def test_failure_removes_stage_and_preserves_active(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);active=root/'current';active.mkdir();(active/'package.json').write_text('previous');real=Path.is_file
            with patch.object(Path,'is_file',lambda p:True if str(p)=='/usr/bin/npm' else real(p)),patch.object(mod.subprocess,'run',return_value=SimpleNamespace(returncode=1)):
                with self.assertRaisesRegex(RuntimeError,'npm ci falhou'):mod.stage_core(VPS,root)
            self.assertEqual((active/'package.json').read_text(),'previous');self.assertFalse(list(root.glob('.stage-core-*')))
