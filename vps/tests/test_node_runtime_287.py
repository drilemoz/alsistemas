import hashlib, io, os, sys, tarfile, tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_runtime as runtime
import node_dependencies as deps
from managed_hosting import HostingError

@unittest.skipUnless(os.geteuid()==0,'root-owned production tree simulation')
class Provision(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        self.root=Path(temp.name); self.base=self.root/'runtimes'; self.base.mkdir()
        self.prefix='node-v22.16.0-linux-x64'; self.archive=self.root/(self.prefix+'.tar.xz')
        self.signed=self.root/'SHASUMS256.txt.asc'; self.signed.write_text('signed')
        self.key=self.root/'trusted.kbx'; self.key.write_text('key')
        self.calls=[]
        for obj,attr,val in [(runtime.platform,'machine','x86_64'),(runtime.shutil,'disk_usage',SimpleNamespace(free=5*1024**3))]:
            p=patch.object(obj,attr,return_value=val); p.start(); self.addCleanup(p.stop)
    def make(self,extra=None):
        with tarfile.open(self.archive,'w:xz') as t:
            for name,content in [('bin/node',b'fake binary'),('lib/node_modules/npm/bin/npm-cli.js',b'fake npm')]:
                i=tarfile.TarInfo(self.prefix+'/'+name); i.size=len(content); i.mode=0o755; t.addfile(i,io.BytesIO(content))
            i=tarfile.TarInfo(self.prefix+'/bin/npm'); i.type=tarfile.SYMTYPE; i.linkname='../lib/node_modules/npm/bin/npm-cli.js'; t.addfile(i)
            if extra: t.addfile(extra)
    def verify(self,args,**kwargs):
        self.calls.append(args)
        Path(args[args.index('--output')+1]).write_text(hashlib.sha256(self.archive.read_bytes()).hexdigest()+'  '+self.archive.name+'\n')
        return SimpleNamespace(returncode=0)
    def test_provision_and_inventory_without_execution(self):
        self.make(); meta=runtime.provision(self.archive,self.signed,self.key,self.base,self.verify)
        self.assertEqual(meta['version'],'22.16.0'); self.assertEqual(len(self.calls),1)
        self.assertEqual(self.calls[0][0],'/usr/bin/gpgv')
        self.assertTrue((self.base/'22/bin/npm').is_symlink())
        inv=runtime.inventory(self.base)['runtimes']; self.assertTrue(inv[0]['verifiedImport']); self.assertFalse(inv[1]['ready'])
        with self.assertRaisesRegex(HostingError,'já existe'): runtime.provision(self.archive,self.signed,self.key,self.base,self.verify)
    def test_bad_signature_and_hash(self):
        self.make()
        with self.assertRaisesRegex(HostingError,'Assinatura'): runtime.provision(self.archive,self.signed,self.key,self.base,lambda *a,**k:SimpleNamespace(returncode=1))
        def bad(args,**kwargs):
            Path(args[args.index('--output')+1]).write_text('0'*64+'  '+self.archive.name+'\n'); return SimpleNamespace(returncode=0)
        with self.assertRaisesRegex(HostingError,'SHA-256'): runtime.provision(self.archive,self.signed,self.key,self.base,bad)
        self.assertFalse((self.base/'22').exists())
    def test_path_escape_and_symlink(self):
        for i in [tarfile.TarInfo(self.prefix+'/../../escape'),tarfile.TarInfo(self.prefix+'/bin/evil')]:
            if i.name.endswith('evil'): i.type=tarfile.SYMTYPE; i.linkname='/etc/passwd'
            self.make(i)
            with self.assertRaises(HostingError): runtime.provision(self.archive,self.signed,self.key,self.base,self.verify)
            self.assertFalse((self.base/'22').exists())
    def test_wrong_architecture(self):
        self.make()
        with patch.object(runtime.platform,'machine',return_value='aarch64'):
            with self.assertRaisesRegex(HostingError,'arquitetura'): runtime.provision(self.archive,self.signed,self.key,self.base,self.verify)
        self.assertEqual(self.calls,[])

class Logs(unittest.TestCase):
    def test_current_candidate_only(self):
        target=Path('/fake/portal'); calls=[]
        items=[{'project':'other','sha256':'a','id':'b'*24},{'project':'portal','sha256':'old','id':'c'*24},{'project':'portal','sha256':'a','id':'d'*24}]
        def run(args,**kw):
            calls.append(args); return SimpleNamespace(returncode=0,stdout='\x1b[31mmessage\x1b[0m\n'+'x'*500+'\n')
        with patch.object(deps,'candidate_status',return_value={'sha256':'a'}),patch.object(deps,'records',return_value=items):
            result=deps.logs(target,run)
        self.assertEqual(result['job'],'d'*24); self.assertIn('--unit=als-node-deps-'+'d'*24+'.service',calls[0]); self.assertEqual(result['lines'][0],'message'); self.assertEqual(len(result['lines'][1]),400)
    def test_no_job_no_journal(self):
        with patch.object(deps,'candidate_status',return_value={'sha256':'a'}),patch.object(deps,'records',return_value=[]):
            self.assertEqual(deps.logs(Path('/fake/portal'),lambda *a,**k:self.fail('unexpected journal'))['state'],'empty')
