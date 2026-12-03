import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, Mock
from subprocess import CompletedProcess
sys.path.insert(0,str(Path(__file__).parents[1]/'admin'))
import institutional_portal as p

class InstitutionalTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name); self.a=self.root/'sites-available';self.e=self.root/'sites-enabled';self.a.mkdir();self.e.mkdir()
        self.own=self.a/p.NAME;self.link=self.e/p.NAME
        self.commands=[]
        response=Mock(status=200);response.read.return_value=b'{"service":"al-sistemas-institutional-v1","ok":true}'
        response.__enter__=Mock(return_value=response);response.__exit__=Mock(return_value=False)
        for target,value in [('urllib.request.urlopen',response),('certificate_ready',True)]:
            mock=patch.object(p.urllib.request,'urlopen',return_value=value) if target.startswith('urllib') else patch.object(p,target,return_value=value)
            mock.start();self.addCleanup(mock.stop)
    def runner(self,args,**kwargs):
        self.commands.append(args);return CompletedProcess(args,0,stdout='',stderr='')
    def call(self,op,runner=None):return p.execute({'action':'institutional_portal','operation':op},self.a,self.e,runner or self.runner)
    def test_prepare_publish_and_idempotence(self):
        self.assertTrue(self.call('prepare')['prepared']);self.assertTrue(self.link.is_symlink());self.assertNotIn('proxy_pass',self.own.read_text())
        self.assertTrue(self.call('publish')['configured']);self.assertIn('127.0.0.1:8182',self.own.read_text());self.assertNotIn('8181',self.own.read_text());self.assertTrue(self.call('status')['configured'])
        self.assertTrue(self.call('prepare')['configured'])
    def test_conflict_preserves_other_vhost(self):
        other=self.a/'existing.conf';other.write_text('server_name '+p.DOMAIN+';');self.assertTrue(self.call('status')['conflict'])
        with self.assertRaises(ValueError):self.call('publish')
        self.assertFalse(self.own.exists());self.assertEqual(other.read_text(),'server_name '+p.DOMAIN+';')
    def test_reload_failure_restores_previous(self):
        self.call('prepare');before=self.own.read_text()
        def fail(args,**kwargs):
            result=self.runner(args,**kwargs)
            if args[-1]=='nginx':result.returncode=1
            return result
        with self.assertRaises(ValueError):self.call('publish',fail)
        self.assertEqual(self.own.read_text(),before);self.assertTrue(self.link.is_symlink())
    def test_foreign_file_never_overwritten(self):
        self.own.write_text('foreign')
        with self.assertRaises(ValueError):self.call('prepare')
        self.assertEqual(self.own.read_text(),'foreign')
