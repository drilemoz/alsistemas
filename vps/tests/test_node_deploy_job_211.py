import json, os, sys, tempfile, time, unittest, zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_deploy_job as job
import node_deploy_cli as cli
import managed_hosting as hosting

class AutoDeployment(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        self.base=Path(temp.name); self.base.chmod(0o700)
        self.target=self.base/'portal'
        self.plan={'sha256':'a'*64,'technology':'nextjs','runtimeMajor':22,'state':'blocked','lockfiles':[],'blockers':['Falta package-lock.json']}
    def fake(self,args,**kwargs):
        if args[0]=='/usr/bin/systemctl': return SimpleNamespace(returncode=1,stdout='LoadState=not-found\n',stderr='')
        return SimpleNamespace(returncode=0,stdout='',stderr='')
    @unittest.skipUnless(os.geteuid()==0,'root-owned deployment state')
    def test_start_fixed_unit_and_persisted_status(self):
        with patch.object(hosting,'read_hosting',return_value={'domain':cli.DOMAIN}),patch.object(hosting,'candidate_status',return_value=self.plan):
            calls=[]
            def runner(args,**kwargs): calls.append(args); return self.fake(args,**kwargs)
            state=job.start(self.target,'a'*64,runner,self.base)
        self.assertEqual(state['domain'],cli.DOMAIN); self.assertEqual(state['state'],'queued');self.assertEqual(job.read('portal',self.base),state)
        self.assertEqual((self.base/'portal.json').stat().st_mode&0o777,0o600)
        launch=calls[-1]; self.assertEqual(launch[-4:],['/usr/bin/python3','/usr/local/libexec/node_deploy_job.py','portal',state['id']]);self.assertIn('--no-block',launch)
        self.assertNotIn('a'*64,launch)
        with patch.object(job,'boot_id',return_value='different'):
            self.assertEqual(job.status('portal',self.fake,self.base)['state'],'interrupted')
        self.assertEqual(job.read('portal',self.base)['state'],'queued')
    def test_reject_domain_hash_lock_and_concurrent(self):
        cases=[('not-a-domain',self.plan,'a'*64), (cli.DOMAIN,self.plan,'b'*64),(cli.DOMAIN,{**self.plan,'blockers':['lock','scripts']},'a'*64),(cli.DOMAIN,self.plan,';id')]
        for domain,plan,digest in cases:
            with patch.object(hosting,'read_hosting',return_value={'domain':domain}),patch.object(hosting,'candidate_status',return_value=plan):
                with self.assertRaises(hosting.HostingError):job.start(self.target,digest,self.fake,self.base)
        with patch.object(hosting,'read_hosting',return_value={'domain':cli.DOMAIN}),patch.object(hosting,'candidate_status',return_value=self.plan),patch.object(job,'unit_state',return_value=True):
            with self.assertRaises(hosting.HostingError):job.start(self.target,'a'*64,self.fake,self.base)
    def test_worker_records_failure_without_subprocess_secrets(self):
        import subprocess
        initial={'ok':True,'state':'queued','step':0,'id':'b'*24,'sha256':'a'*64,'boot':job.boot_id(),'domain':'apps.example.org'}
        helper=SimpleNamespace(valid_name=lambda n:n,TaskError=type('TaskError',(Exception,),{}))
        writes=[]
        def run(helper,args):
            self.assertEqual(args.domain,'apps.example.org'); self.assertEqual(args.expected,'a'*64);self.assertTrue(args.external);self.assertIsNone(args.zip)
            cli.progress('4/6 Compilando...')
            raise subprocess.CalledProcessError(1,['command','secret-value'],stderr='secret-value')
        with patch.object(cli,'load_helper',return_value=helper),patch.object(job,'read',return_value=initial),patch.object(job,'write',side_effect=lambda n,d:writes.append(dict(d))),patch.object(cli,'deploy',side_effect=run),patch.object(cli,'progress'):
            self.assertEqual(job.worker('portal','b'*24),1)
        self.assertEqual(writes[-1]['state'],'failed');self.assertEqual(writes[-1]['step'],4);self.assertNotIn('secret-value',str(writes))
    def test_worker_success(self):
        initial={'ok':True,'state':'queued','step':0,'id':'b'*24,'sha256':'a'*64,'boot':job.boot_id(),'domain':'apps.example.org'}
        helper=SimpleNamespace(valid_name=lambda n:n,TaskError=type('TaskError',(Exception,),{}))
        writes=[]
        with patch.object(cli,'load_helper',return_value=helper),patch.object(job,'read',return_value=initial),patch.object(job,'write',side_effect=lambda n,d:writes.append(dict(d))),patch.object(cli,'deploy',return_value={'ok':True}),patch.object(cli,'progress'):
            self.assertEqual(job.worker('portal','b'*24),0)
        self.assertEqual(writes[-1]['state'],'success');self.assertEqual(writes[-1]['step'],6)
    def test_files_classified_and_private_names_not_values(self):
        manifest={'engines':{'node':'22.x'},'dependencies':{'next':'16.4.6'},'scripts':{'build':'next build','start':'next start'}}
        archive=self.base/'portal.zip'
        with zipfile.ZipFile(archive,'w') as z:
            for path,value in {'Portal/package.json':json.dumps(manifest),'Portal/.env':'SECRET=private-value','Portal/.env.example':'SECRET=','Portal/.github/workflows/ci.yml':'ignored','Portal/.eslintrc.json':'{}','Portal/app/[slug]/page.tsx':'source','Portal/README.md':'doc'}.items(): z.writestr(path,value)
        with zipfile.ZipFile(archive) as z: result=hosting.source_profile(z)
        self.assertEqual(result['preflight']['blockedNames'],['.env']);self.assertEqual(result['preflight']['ignoredFiles'],2)
        self.assertEqual(result['preflight']['sourceFiles'],4);self.assertNotIn('private-value',str(result))
    def test_https_requires_api_success(self):
        with patch.object(cli,'checked',side_effect=[SimpleNamespace(stdout='302'),SimpleNamespace(stdout='200')]):cli.verify_https(cli.DOMAIN)
        with patch.object(cli,'checked',side_effect=[SimpleNamespace(stdout='200'),SimpleNamespace(stdout='302')]):
            with self.assertRaises(hosting.HostingError):cli.verify_https(cli.DOMAIN)

if __name__=='__main__':unittest.main()
