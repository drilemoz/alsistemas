import json, os, sys, tempfile, unittest, subprocess, shutil
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_config as config
from managed_hosting import HostingError

@unittest.skipUnless(os.geteuid()==0,'root-owned fixtures')
class Config(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name); self.base=self.root/'env'; self.base.mkdir(mode=0o700); self.target=self.root/'portal'
    def test_write_only_and_project_isolation(self):
        val='mongodb+srv://user:password@cluster.example/database?retryWrites=true'
        r=config.save(self.target,'set','MONGODB_URI',val,self.base)
        self.assertNotIn(val,json.dumps(r)); self.assertEqual(r['variables'],[{'name':'MONGODB_URI','scope':'runtime'}]); self.assertEqual(r['publicRevision'],'none')
        f=self.base/'portal.json'; self.assertEqual(f.stat().st_mode & 0o777,0o600); self.assertEqual(config.load(self.target,self.base)['values']['MONGODB_URI'],val)
        self.assertEqual(config.load(self.root/'other',self.base)['values'],{})
        self.assertEqual(config.save(self.target,'remove','MONGODB_URI',base=self.base)['variables'],[])
    def test_public_snapshot_excludes_private_and_revision_changes(self):
        a=config.save(self.target,'set','APP_SECRET','secret',self.base)
        b=config.save(self.target,'set','NEXT_PUBLIC_SITE','hello',self.base)
        self.assertNotEqual(a['publicRevision'],b['publicRevision']); c=config.save(self.target,'set','APP_SECRET','new',self.base)
        self.assertEqual(b['publicRevision'],c['publicRevision']); self.assertNotEqual(b['revision'],c['revision'])
        path=self.root/'snapshot'; self.assertTrue(config.public_snapshot(config.load(self.target,self.base),path)); self.assertEqual(json.loads(path.read_text()),{'values':{'NEXT_PUBLIC_SITE':'hello'}})
    def test_reserved_and_bad_values(self):
        for key,value in [('NODE_OPTIONS','--require=x'),('LD_PRELOAD','x'),('PATH','x'),('APP_A','x\nX=evil'),('MONGODB_URI','not-uri'),('APP_A','x'*1537)]:
            with self.assertRaises(HostingError): config.save(self.target,'set',key,value,self.base)
        self.assertFalse((self.base/'portal.json').exists())
    def test_symlink_and_permissions(self):
        f=self.root/'other.json'; f.write_text('sensitive'); (self.base/'portal.json').symlink_to(f)
        with self.assertRaises(HostingError): config.load(self.target,self.base)
        self.assertEqual(f.read_text(),'sensitive'); (self.base/'portal.json').unlink(); self.base.chmod(0o755)
        with self.assertRaises(HostingError): config.save(self.target,'set','APP_A','value',self.base)
    def test_real_node_preload_no_shell_evaluation(self):
        node=shutil.which('node')
        if not node: self.skipTest('Node ausente')
        creds=self.root/'credentials'; creds.mkdir(); (creds/'als-app-config').write_text(json.dumps({'values':{'APP_A':'$HOME; $(echo bad) "quoted"'}}))
        p=subprocess.run([node,'--import='+config.PRELOAD,'-e','process.stdout.write(process.env.APP_A)'],env={**os.environ,'CREDENTIALS_DIRECTORY':str(creds)},capture_output=True,text=True,check=True)
        self.assertEqual(p.stdout,'$HOME; $(echo bad) "quoted"')
