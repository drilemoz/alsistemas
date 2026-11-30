import sys
import unittest
import tempfile
from pathlib import Path
from types import SimpleNamespace
from subprocess import CompletedProcess, TimeoutExpired
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import project_diagnostics as d


def response(args, active='active', load='loaded', enabled='enabled', can='yes'):
    return CompletedProcess(args,0,f'LoadState={load}\nActiveState={active}\nUnitFileState={enabled}\nCanReload={can}\nSubState=running\nResult=success\n','')

class HealthRepairs(unittest.TestCase):
    def test_health_only_suggests_allowlisted_stopped_units(self):
        calls=[]
        def runner(args,**kw):
            calls.append(args)
            unit=args[2]
            if unit=='nginx.service': return response(args,active='failed')
            if unit=='php8.3-fpm.service': return response(args,active='inactive',enabled='masked')
            if unit=='mariadb.service': return response(args,active='activating')
            if unit=='alsistemas-terminal.socket': return response(args,active='inactive',load='not-found')
            return response(args,active='inactive')
        fs=SimpleNamespace(f_blocks=100,f_bavail=9,f_files=100,f_favail=10)
        with tempfile.TemporaryDirectory() as tmp, patch.object(d.os,'statvfs',return_value=fs):
            result=d.collect(Path(tmp),runner,'health')
        self.assertEqual({x['repair'] for x in result['suggestions']},{'nginx-start','inbox-start'})
        self.assertEqual(len(calls),5)
        self.assertTrue(all(x[1]=='show' for x in calls))
        self.assertEqual([x['code'] for x in result['checks'][:4]],[1,1,1,1])

    def test_health_unknown_and_timeout_do_not_suggest(self):
        def runner(args,**kw): raise TimeoutExpired(args,5)
        fs=SimpleNamespace(f_blocks=100,f_bavail=30,f_files=0,f_favail=0)
        with patch.object(d.os,'statvfs',return_value=fs):
            result=d.collect(Path('/tmp'),runner,'health')
        self.assertEqual(result['suggestions'],[])
        self.assertEqual([x['code'] for x in result['checks'][:4]],[0,2,0,2])
        self.assertTrue(all(x['code']==2 for x in result['checks'][4:]))

    def test_reload_validated_and_never_restarts(self):
        for repair,unit,validator in [('nginx-reload','nginx.service','/usr/sbin/nginx'),('php-reload','php8.3-fpm.service','/usr/sbin/php-fpm8.3')]:
            calls=[]
            def runner(args,**kw):
                calls.append(args)
                return response(args) if args[1]=='show' else CompletedProcess(args,0,'','')
            result=d.repair_project(Path('/tmp'),repair,runner)
            self.assertTrue(result['submitted'])
            self.assertEqual(calls[1],[validator,'-t'])
            self.assertEqual(calls[3],['/bin/systemctl','--no-block','reload',unit])
            self.assertIn('solicitada',result['message'])
            self.assertEqual(len(calls),5)

    def test_reload_blocks_invalid_configuration(self):
        calls=[]
        def runner(args,**kw):
            calls.append(args)
            return response(args) if args[1]=='show' else CompletedProcess(args,1,'','invalid')
        with self.assertRaisesRegex(ValueError,'Configuração inválida'):
            d.repair_project(Path('/tmp'),'php-reload',runner)
        self.assertEqual(len(calls),2)

    def test_reload_blocks_inactive_masked_or_unsupported(self):
        for props in [{'active':'inactive'},{'can':'no'},{'enabled':'masked'},{'load':'not-found'}]:
            calls=[]
            def runner(args,**kw): calls.append(args); return response(args,**props)
            with self.assertRaises(ValueError): d.repair_project(Path('/tmp'),'nginx-reload',runner)
            self.assertEqual(len(calls),1)

    def test_reload_blocks_state_change_after_validation(self):
        calls=[]
        def runner(args,**kw):
            calls.append(args)
            return response(args,active='active' if len(calls)==1 else 'failed') if args[1]=='show' else CompletedProcess(args,0,'','')
        with self.assertRaisesRegex(ValueError,'Estado do serviço mudou'):
            d.repair_project(Path('/tmp'),'nginx-reload',runner)
        self.assertEqual(len(calls),3)

    def test_inbox_only_starts_known_path(self):
        calls=[]
        def runner(args,**kw):
            calls.append(args)
            return response(args,active='inactive' if len(calls)==1 else 'active') if args[1]=='show' else CompletedProcess(args,0,'','')
        result=d.repair_project(Path('/tmp'),'inbox-start',runner)
        self.assertTrue(result['submitted'])
        self.assertEqual(calls[1],['/bin/systemctl','--no-block','start','alsistemas-inbox.path'])
        with self.assertRaises(ValueError): d.repair_project(Path('/tmp'),'sshd-reload',lambda *a,**k:self.fail('Unexpected command'))
