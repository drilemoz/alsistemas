import json,os,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch,Mock
from subprocess import CompletedProcess
sys.path.insert(0,str(Path(__file__).parents[1]/'admin'))
import institutional_portal as p
from helper import nginx_config

class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.base=Path(self.tmp.name);self.root=self.base/'projects';self.a=self.base/'sites-available';self.e=self.base/'sites-enabled';self.backups=self.base/'backups'
        for x in (self.root,self.a,self.e):x.mkdir()
        self.project=self.root/'alsistemas';self.project.mkdir();(self.project/'public').mkdir();self.index=self.project/'public/index.html';self.index.write_text(p.PLACEHOLDER)
        (self.project/'.alsistemas.json').write_text(json.dumps({'managedBy':'AL Sistemas','type':'static','domain':p.DOMAIN,'hosting':True}))
        self.old=self.a/'als-alsistemas.conf';self.old.write_text(nginx_config('alsistemas',p.DOMAIN,'static',self.root,hosting=True,tls=True));self.legacy=self.e/self.old.name;self.legacy.symlink_to(self.old);self.before=self.old.read_text();self.fail_health=False;self.health_sequence=[];self.health_calls=0
        response=Mock(status=200);response.read.return_value=b'{"service":"al-sistemas-institutional-v1","ok":true}';response.__enter__=Mock(return_value=response);response.__exit__=Mock(return_value=False)
        for m in (patch.object(p.urllib.request,'urlopen',return_value=response),patch.object(p,'certificate_ready',return_value=True),patch.object(p.time,'sleep')):m.start();self.addCleanup(m.stop)
    def runner(self,args,**kwargs):
        if args[0]=='/usr/bin/curl':
            self.health_calls+=1
            if self.health_sequence:
                code,body=self.health_sequence.pop(0)
                return CompletedProcess(args,code,stdout=body,stderr='')
            return CompletedProcess(args,int(self.fail_health),stdout='{"service":"al-sistemas-institutional-v1","ok":true}',stderr='')
        return CompletedProcess(args,0,stdout='',stderr='')
    def call(self,op):return p.execute({'action':'institutional_portal','operation':op},self.a,self.e,self.runner,root=self.root,nginx_config=nginx_config,backups=self.backups)
    def test_migrate_placeholder(self):
        self.assertEqual(self.call('status')['migrationProject'],'alsistemas');r=self.call('migrate');self.assertTrue(r['configured']);self.assertFalse(self.old.exists());self.assertFalse(self.legacy.is_symlink());self.assertEqual((Path(r['backup'])/self.old.name).read_text(),self.before);self.assertEqual(self.index.read_text(),p.PLACEHOLDER);self.assertTrue(self.call('status')['configured'])
    def test_custom_content_refused(self):
        self.index.write_text('real content');self.assertIsNone(self.call('status')['migrationProject']);self.assertRaises(ValueError,self.call,'migrate');self.assertEqual(self.old.read_text(),self.before)
    def test_health_failure_rolls_back(self):
        self.fail_health=True;self.assertRaisesRegex(ValueError,'anterior restaurada',self.call,'migrate');self.assertEqual(self.old.read_text(),self.before);self.assertTrue(self.legacy.is_symlink());self.assertFalse((self.a/p.NAME).exists())
    def test_second_vhost_refused(self):
        (self.a/'other.conf').write_text('server_name '+p.DOMAIN+';');self.assertIsNone(self.call('status')['migrationProject']);self.assertRaises(ValueError,self.call,'migrate')
    def test_inactive_placeholder(self):
        self.legacy.unlink();self.assertEqual(self.call('status')['migrationProject'],'alsistemas');self.assertTrue(self.call('migrate')['configured'])
    def test_alias_refused(self):
        (self.e/'alias.conf').symlink_to(self.old);self.assertIsNone(self.call('status')['migrationProject'])

    def test_reload_delay_then_portal_ready(self):
        self.health_sequence=[(22,''),(0,'<h1>old site</h1>')]
        self.assertTrue(self.call('migrate')['configured']);self.assertEqual(self.health_calls,3)
    def test_invalid_certificate_has_specific_error(self):
        self.health_sequence=[(60,'')]
        with self.assertRaisesRegex(ValueError,'curl 60.*anterior restaurada'):
            self.call('migrate')
        self.assertEqual(self.health_calls,1);self.assertEqual(self.old.read_text(),self.before)
    def test_http_error_retries_and_restores(self):
        self.health_sequence=[(22,'')]*6
        with self.assertRaisesRegex(ValueError,'curl 22.*anterior restaurada'):
            self.call('migrate')
        self.assertEqual(self.health_calls,6);self.assertTrue(self.legacy.is_symlink())
