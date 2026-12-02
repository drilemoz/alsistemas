import hashlib,json,os,sys,tempfile,unittest,zipfile
from functools import partial
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_deploy_cli as cli
import managed_hosting as hosting

class DirectDeployTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup); self.root=Path(temp.name)
        self.manifest={'name':'portal','engines':{'node':'22.x'},'scripts':{'build':'next build','start':'next start'},'dependencies':{'next':'16.4.6'}}
    def archive(self, manifest=None, path='Portal/package.json'):
        file=self.root/'source.zip'
        with zipfile.ZipFile(file,'w') as z:
            z.writestr(path,json.dumps(self.manifest if manifest is None else manifest)); z.writestr('Portal/app/page.jsx','export default function Page() {return null}')
        return file
    def test_lock_added_to_correct_wrapper(self):
        source=self.archive(); output=self.root/'locked.zip'
        with zipfile.ZipFile(source) as z: profile,entry=cli.package_entry(z)
        self.assertEqual(profile['node'],'22.x'); self.assertEqual(entry,'Portal/package.json')
        lock={'lockfileVersion':3,'packages':{'':{'dependencies':self.manifest['dependencies']},'node_modules/next':{'version':'16.4.6','resolved':'https://registry.npmjs.org/next/-/next-16.4.6.tgz','integrity':'sha512-AAAA'}}}
        digest=cli.add_lock(source,output,entry,json.dumps(lock).encode())
        self.assertEqual(digest,hashlib.sha256(output.read_bytes()).hexdigest())
        with zipfile.ZipFile(output) as z:
            self.assertEqual(cli.package_entry(z)[0]['lockfiles'],['package-lock.json'])
            self.assertEqual(json.loads(z.read(entry)),self.manifest)
            target=self.root/'portal'; target.mkdir(); (target/'.alsistemas.json').write_text(json.dumps({'managedBy':'AL Sistemas','type':'static','hosting':True}))
            stage=self.root/'stage'; stage.mkdir()
            result=hosting.node_candidate(z,target,stage,target.stat().st_uid,digest)
            self.assertEqual(result['state'],'prepared')
    def test_reject_non_registry_and_wrong_engine(self):
        for manifest in [dict(self.manifest,dependencies={'next':'https://evil.example/p.tgz'}),dict(self.manifest,engines={'node':'18.x'}),dict(self.manifest,workspaces=['packages/*'])]:
            with zipfile.ZipFile(self.archive(manifest)) as z, self.assertRaises(hosting.HostingError): cli.package_entry(z)
    def test_reject_traversal(self):
        with zipfile.ZipFile(self.archive(path='../package.json')) as z,self.assertRaises(hosting.HostingError): cli.package_entry(z)
    def test_snapshot_rejects_symlink(self):
        source=self.archive(); link=self.root/'link.zip'; link.symlink_to(source)
        with self.assertRaises(OSError): cli.snapshot_zip(link,self.root/'copy.zip')
    def test_runtime_uses_existing(self):
        with patch.object(cli.deps,'runtime_path',return_value=Path('/opt/alsistemas-node/runtimes/22')):
            self.assertEqual(cli.provision_runtime(22),Path('/opt/alsistemas-node/runtimes/22'))
    def test_wait_success_and_failure(self):
        with patch.object(cli.deps,'unit_status',side_effect=['running','installed']): cli.wait_job('a'*24,'deps',10,sleep=lambda _:None)
        with patch.object(cli.deps,'unit_status',return_value='failed'),self.assertRaises(hosting.HostingError): cli.wait_job('a'*24,'build',10)
    @unittest.skipUnless(__import__('os').geteuid()==0,'snapshot exige arquivos root-owned')
    def test_pack_prepared_candidate(self):
        source=self.archive(); target=self.root/'portal'; target.mkdir(); (target/'.alsistemas.json').write_text(json.dumps({'managedBy':'AL Sistemas','type':'static','hosting':True}))
        stage=self.root/'stage'; stage.mkdir()
        with zipfile.ZipFile(source) as z: hosting.node_candidate(z,target,stage,0,'a'*64)
        work=self.root/'work'; work.mkdir(); output=self.root/'from-panel.zip'
        digest=cli.pack_candidate(target,work,output)
        self.assertEqual(digest,hashlib.sha256(output.read_bytes()).hexdigest())
        with zipfile.ZipFile(output) as z: self.assertEqual(cli.package_entry(z)[1],'package.json')
    def domain_fixture(self):
        import types
        class HelperError(Exception): pass
        helper=types.SimpleNamespace(PROJECTS=self.root,TaskError=HelperError,ensure_safe_root=lambda _:None,valid_name=lambda n:n)
        target=self.root/'real-portal'; target.mkdir(); (target/'.alsistemas.json').write_text(json.dumps({'managedBy':'AL Sistemas','type':'static','hosting':True,'domain':cli.DOMAIN}))
        return helper,target
    def test_find_domain(self):
        helper,target=self.domain_fixture()
        # CI runs without root. Keep the real metadata validation, but trust the
        # fixture owner in this test only; production still requires UID 0.
        with patch.object(hosting,'read_hosting',side_effect=partial(hosting.read_hosting,uid=os.geteuid())):
            self.assertEqual(cli.resolve_project(helper,None,cli.DOMAIN),'real-portal')
    def test_find_domain_rejects_unsafe_metadata(self):
        helper,target=self.domain_fixture()
        (target/'.alsistemas.json').chmod(0o666)
        with patch.object(hosting,'read_hosting',side_effect=partial(hosting.read_hosting,uid=os.geteuid())):
            self.assertEqual(cli.resolve_project(helper,None,cli.DOMAIN),'portal')
    @unittest.skipIf(os.geteuid()==0,'verificação de propriedade não-root exige usuário comum')
    def test_find_domain_default_rejects_non_root_metadata(self):
        helper,_=self.domain_fixture()
        self.assertEqual(cli.resolve_project(helper,None,cli.DOMAIN),'portal')

    def test_preflight_rejects_private_and_invalid_lock(self):
        for filename,content in [('Portal/.env','secret'),('Portal/package-lock.json','{}')]:
            source=self.archive()
            with zipfile.ZipFile(source,'a') as z: z.writestr(filename,content)
            with zipfile.ZipFile(source) as z:
                result=hosting.inspect_archive(z,'static')
                self.assertFalse(result['publishable'])
                self.assertTrue(result['preflight']['blockedFiles'] or result['preflight']['lockState']=='invalid')
                with self.assertRaises(hosting.HostingError): cli.package_entry(z)
    def test_next_dynamic_routes_accepted(self):
        source=self.archive()
        with zipfile.ZipFile(source,'a') as z:
            z.writestr('Portal/app/(public)/[slug]/page.jsx','export default function Page() {return null}')
        with zipfile.ZipFile(source) as z:
            result=hosting.inspect_archive(z,'static')
            self.assertEqual(result['preflight']['blockedFiles'],0)
            self.assertEqual(result['technology'],'nextjs')
            self.assertTrue(result['preflight']['manifestCompatible'])
    def test_retry_preserves_prepared_candidate_identity(self):
        plan={'state':'prepared','sha256':'a'*64}
        with patch.object(hosting,'candidate_status',return_value=plan), patch.object(hosting,'node_candidate') as prepare:
            self.assertEqual(cli.candidate_for_deploy(self.root,plan,{'lockfiles':['package-lock.json']},None,'b'*64),plan)
            prepare.assert_not_called()
        with patch.object(hosting,'candidate_status',return_value={**plan,'sha256':'c'*64}):
            with self.assertRaises(hosting.HostingError):
                cli.candidate_for_deploy(self.root,plan,{'lockfiles':['package-lock.json']},None,'b'*64)
    def test_job_slots_preflight_reuses_successful_steps(self):
        info={'state':'installed','buildCompatible':True,'jobsUsed':11,'jobsLimit':12}
        with patch.object(cli.deps,'status',return_value=info),patch.object(cli.build,'status',return_value={'state':'built'}):
            cli.require_job_slots(self.root)
        with patch.object(cli.deps,'status',return_value=info),patch.object(cli.build,'status',return_value={'state':'empty'}):
            with self.assertRaises(hosting.HostingError): cli.require_job_slots(self.root)
        with patch.object(cli.deps,'status',return_value={**info,'state':'empty','jobsUsed':10}):
            with self.assertRaises(hosting.HostingError): cli.require_job_slots(self.root)
