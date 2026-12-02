import json, os, sys, tempfile, unittest, zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import managed_hosting as hosting
import node_deploy_cli as cli
import node_deploy_job as job
import node_build as build
import node_process as process
import node_proxy as proxy

class GenericDeploy(unittest.TestCase):
    def test_manifest_without_build_and_private_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); source=root/'app.zip'; target=root/'app'; target.mkdir(); stage=root/'stage'; stage.mkdir()
            (target/'.alsistemas.json').write_text(json.dumps({'managedBy':'AL Sistemas','hosting':True,'type':'static','domain':'app.example.org'}))
            with zipfile.ZipFile(source,'w') as z:
                z.writestr('app/package.json',json.dumps({'engines':{'node':'22.x'},'scripts':{'start':'node server.js'},'dependencies':{'express':'5.1.0'}}))
                z.writestr('app/server.js','console.log("fixture")')
            with zipfile.ZipFile(source) as z:
                profile,_=cli.package_entry(z)
                self.assertEqual(profile['technology'],'nodejs'); self.assertFalse(profile['scripts']['build'])
                plan=hosting.node_candidate(z,target,stage,os.geteuid(),'a'*64)
                self.assertEqual(plan['runtimeMajor'],22); self.assertEqual(len(plan['blockers']),1)
                self.assertTrue(plan['blockers'][0].startswith('Falta package-lock.json'))
            self.assertIn('run build --if-present',build.COMMAND)
            self.assertIn('export PORT="$4"',process.COMMAND)
            self.assertIn('run start',process.COMMAND)
    def test_generic_domain_and_lock_blockers(self):
        plan={'sha256':'a'*64,'technology':'nodejs','runtimeMajor':22,'state':'blocked','lockfiles':[],'blockers':['Falta package-lock.json']}
        with tempfile.TemporaryDirectory() as tmp,patch.object(hosting,'read_hosting',return_value={'domain':'app.example.org'}),patch.object(hosting,'candidate_status',return_value=plan),patch.object(job,'unit_state',return_value=False),patch.object(job,'write') as write:
            target=Path(tmp)/'app'; result=job.start(target,'a'*64,lambda *a,**k:SimpleNamespace(returncode=0),Path(tmp))
            self.assertEqual(result['domain'],'app.example.org');self.assertEqual(write.call_args.args[1]['domain'],'app.example.org')
            plan['blockers']=['Outro bloqueio']
            with self.assertRaises(hosting.HostingError): job.start(target,'a'*64,base=Path(tmp))
    def test_generic_https_no_portal_api(self):
        with patch.object(cli,'checked',return_value=SimpleNamespace(stdout='200')) as check:
            cli.verify_https('app.example.org')
            self.assertEqual(check.call_count,1);self.assertIn('https://app.example.org/',check.call_args.args[0])
    def test_generic_proxy_eligibility_and_vite_separate(self):
        with patch.object(proxy,'config_state',return_value=('app.example.org',None,None,None,None,True)),patch.object(proxy,'candidate_status',return_value={'technology':'nodejs'}) as plan,patch.object(proxy,'process_status',return_value={'state':'running','stale':False,'canRestart':True}),patch.object(Path,'is_file',return_value=True):
            self.assertTrue(proxy.status(None,None,None,None)['canPublish'])
            plan.return_value={'technology':'vite'}
            self.assertFalse(proxy.status(None,None,None,None)['canPublish'])
    def test_unknown_domain_never_defaults_to_portal(self):
        with tempfile.TemporaryDirectory() as tmp:
            helper=SimpleNamespace(PROJECTS=Path(tmp),ensure_safe_root=lambda _:None,TaskError=RuntimeError,valid_name=lambda n:n)
            with self.assertRaises(hosting.HostingError): cli.resolve_project(helper,None,'app.example.org')
