import hashlib,json,os,sys,tempfile,unittest,zipfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import helper
import managed_hosting as host

class NodeCandidate(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name); self.target=self.root/'portal'; self.uid=os.getuid()
        helper.create_project({'action':'create_project','name':'portal','type':'static','displayName':'Portal'},self.root)
        self.bundle=self.root/('upload-'+'a'*24+'.zip')
        self.package={'engines':{'node':'22.x'},'dependencies':{'next':'1.0.0'},'scripts':{'build':'next build','start':'next start','preinstall':'touch SHOULD_NOT_RUN'}}
        self.lock={'lockfileVersion':3,'packages':{'':{'dependencies':self.package['dependencies']},'node_modules/next':{'version':'1.0.0','resolved':'https://registry.npmjs.org/next/-/next-1.0.0.tgz','integrity':'sha512-YWJj'}}}
    def prepare(self,files):
        with zipfile.ZipFile(self.bundle,'w',zipfile.ZIP_DEFLATED) as z:
            for name,data in files: z.writestr(name,data)
        return host.deploy({'action':'prepare_node_zip','name':'portal','upload':self.bundle.name,'sha256':hashlib.sha256(self.bundle.read_bytes()).hexdigest()},self.target,self.root,self.uid,self.uid,prepare_only=True)
    def inputs(self,lock=True):
        result=[('Portal/package.json',json.dumps(self.package)),('Portal/app/page.jsx','example'),('Portal/.env.example','example'),('Portal/.github/workflows/ci.yml','ignored')]
        if lock: result.append(('Portal/package-lock.json',json.dumps(self.lock)))
        return result
    def test_persistent_private_candidate_and_atomic_replace(self):
        old=(self.target/'public/index.html').read_bytes()
        self.assertEqual(host.candidate_status(self.target,self.uid)['state'],'empty')
        result=self.prepare(self.inputs(False))
        self.assertEqual(result['state'],'blocked'); self.assertEqual(result['runtimeMajor'],22); self.assertEqual(result['skipped'],2)
        folder=self.target/host.NODE_CANDIDATE
        self.assertEqual(folder.stat().st_mode&0o777,0o700)
        self.assertEqual((folder/'source/package.json').stat().st_mode&0o777,0o600)
        self.assertFalse((folder/'source/.env.example').exists())
        self.assertEqual(host.candidate_status(self.target,self.uid),result)
        result=self.prepare(self.inputs())
        self.assertEqual(result['state'],'prepared'); self.assertFalse(result['installSupported']); self.assertEqual(result['dependencyPolicy'],'npm ci --ignore-scripts')
        self.assertEqual(host.candidate_status(self.target,self.uid),result)
        self.assertEqual((self.target/'public/index.html').read_bytes(),old)
        self.assertFalse((self.target/'.als-release.json').exists()); self.assertFalse(list(self.target.glob('.als-stage-*')))
        self.assertFalse(list(folder.rglob('SHOULD_NOT_RUN')))
    def test_invalid_upload_preserves_candidate(self):
        result=self.prepare(self.inputs())
        for path in ('Portal/.env','Portal/.npmrc','Portal/secret.key','Portal/../bad'):
            with self.subTest(path=path),self.assertRaises(host.HostingError): self.prepare(self.inputs()+[(path,'private')])
            self.assertEqual(host.candidate_status(self.target,self.uid),result)
        with self.assertRaises(host.HostingError): self.prepare([('index.html','site')])
    def test_lock_policy_and_version(self):
        self.lock['packages']['node_modules/next']['resolved']='https://example.org/x'
        self.assertEqual(self.prepare(self.inputs())['state'],'blocked')
        self.lock['packages']['node_modules/next']['resolved']='https://registry.npmjs.org/next/-/next-1.0.0.tgz'
        self.package['engines']['node']='>=22'
        result=self.prepare(self.inputs()); self.assertIsNone(result['runtimeMajor']); self.assertEqual(result['state'],'blocked')
    def test_rejects_candidate_symlink(self):
        folder=self.target/host.NODE_CANDIDATE
        folder.symlink_to(self.root,target_is_directory=True)
        with self.assertRaises(host.HostingError): self.prepare(self.inputs())
        with self.assertRaises(host.HostingError): host.candidate_status(self.target,self.uid)
