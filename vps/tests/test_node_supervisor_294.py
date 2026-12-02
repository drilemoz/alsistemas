import json, os, sys, tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_supervisor as sup
import node_process as process
import node_network as net
import node_proxy as proxy
import helper
from managed_hosting import HostingError

@unittest.skipUnless(os.geteuid()==0,'root-owned fixtures')
class SupervisorTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup)
        self.root=Path(t.name); self.target=self.root/'portal'; self.target.mkdir()
        (self.target/'.alsistemas.json').write_text(json.dumps({'managedBy':'AL Sistemas','type':'static','hosting':True,'domain':'portal.example.com'}))
        self.a=self.root/'available'; self.a.mkdir(); self.e=self.root/'enabled'; self.e.mkdir(); self.u=self.root/'units'; self.u.mkdir(); self.jobs=self.root/'jobs'; self.jobs.mkdir(mode=0o700)
        self.dep='a'*24; self.build='b'*24; self.token='c'*24
        self.sha='d'*64; self.plan={'state':'prepared','technology':'nextjs','runtimeMajor':22,'sha256':self.sha,'blockers':[]}
        self.conf=self.a/'als-portal.conf'; self.original=helper.nginx_config('portal','portal.example.com','static',self.root,hosting=True,tls=True)
        self.conf.write_text(proxy.render('portal','portal.example.com',self.token)); (self.e/self.conf.name).symlink_to(self.conf)
        self.record(self.dep,'deps',isolationVersion=2); self.record(self.build,'build',dependencyJob=self.dep,publicRevision='none')
        self.record(self.token,'preview',recoveryVersion=1,runtimeMajor=22,technology='nextjs',dependencyJob=self.dep,buildJob=self.build,port=41000,configRevision='none',networkRevision='none',networkMode='isolated')
        self.calls=[]
    def record(self,token,kind,**extra):
        folder=self.jobs/token; folder.mkdir(mode=0o700); f=folder/'job.json'; f.write_text(json.dumps(dict(id=token,project='portal',sha256=self.sha,kind=kind,created=len(list(self.jobs.iterdir())),**extra))); f.chmod(0o600)
    def run_fake(self,args,**kwargs):
        self.calls.append(args)
        return SimpleNamespace(returncode=0,stdout='200' if args[0]=='/usr/bin/curl' else '',stderr='')
    def reconcile(self): return sup.reconcile(self.target,self.a,self.e,helper.nginx_config,helper.atomic_config,self.run_fake,self.u,self.jobs,lambda _:None)
    def test_old_publication_untouched(self):
        (self.jobs/self.token/'job.json').unlink(); (self.jobs/self.token).rmdir()
        self.assertEqual(self.reconcile(),'legacy-or-unpublished'); self.assertFalse(self.calls)
    def test_healthy_no_mutation(self):
        with patch.object(process,'process_info',return_value={'state':'running'}),patch.object(sup,'bridge_active',return_value=True):
            self.assertEqual(self.reconcile(),'healthy')
        self.assertEqual(len(self.calls),1); self.assertIn('--unix-socket',self.calls[0])
    def test_http_error_reported_without_restart(self):
        with patch.object(process,'process_info',return_value={'state':'running'}),patch.object(sup,'bridge_active',return_value=True),patch.object(sup,'health',return_value=False),patch.object(process,'recover') as recover:
            self.assertEqual(self.reconcile(),'http-unhealthy'); recover.assert_not_called()
    def test_missing_process_and_bridge_recovered(self):
        with patch.object(process,'process_info',side_effect=[{'state':'unknown'},{'state':'running'}]),patch.object(process,'recover',return_value={'port':41000}),patch.object(sup,'bridge_active',return_value=False),patch.object(proxy,'create_bridge') as bridge:
            self.assertEqual(self.reconcile(),'recovered'); bridge.assert_called_once_with(self.token,41000,self.u,self.run_fake)
        self.assertTrue(self.conf.read_text().startswith(proxy.MARKER)); self.assertEqual(len(list(self.jobs.iterdir())),3)
    def test_recovery_failure_restores_original(self):
        with patch.object(process,'process_info',return_value={'state':'unknown'}),patch.object(process,'recover',side_effect=HostingError('runtime')):
            self.assertEqual(self.reconcile(),'restored-original')
        self.assertEqual(self.conf.read_text(),self.original); self.assertTrue(any(a[:2]==['/usr/sbin/nginx','-t'] for a in self.calls))
        self.assertEqual(self.reconcile(),'legacy-or-unpublished')
    def test_context_valid_after_transient_units_disappear(self):
        with patch.object(process,'candidate_status',return_value=self.plan),patch.object(process,'runtime_path',return_value=self.root/'runtime'),patch.object(process.config,'load',return_value={'revision':'none','publicRevision':'none','values':{}}),patch.object(process.network,'profile',return_value={'ready':True,'mode':'isolated','revision':'none'}),patch.object(process,'unit_status',return_value='unknown'),patch.object(process,'process_info',return_value={'state':'unknown'}),patch.object(process,'launch') as launch,patch.object(Path,'read_text',autospec=True,side_effect=lambda p,*a,**k:'MemAvailable: 2097152 kB\n' if str(p)=='/proc/meminfo' else p.read_bytes().decode()):
            self.assertEqual(process.recover(self.target,self.token,self.run_fake,base=self.jobs)['id'],self.token); launch.assert_called_once(); self.assertEqual(len(list(self.jobs.iterdir())),3)
    def test_stale_candidate_never_relaunched(self):
        self.plan['sha256']='e'*64
        with patch.object(process,'candidate_status',return_value=self.plan),patch.object(process,'process_info',return_value={'state':'unknown'}),patch.object(process,'launch') as launch:
            with self.assertRaises(HostingError): process.recover(self.target,self.token,self.run_fake,base=self.jobs)
            launch.assert_not_called()
    def test_recover_network_uses_original_revision(self):
        f=self.jobs/self.token/'job.json'; j=json.loads(f.read_text()); j.update(networkMode='external',networkRevision='f'*24); f.write_text(json.dumps(j))
        profiles=[{'ready':False,'mode':'external','revision':'invalid'},{'ready':True,'mode':'external','revision':'f'*24}]
        with patch.object(process,'candidate_status',return_value=self.plan),patch.object(process,'runtime_path',return_value=self.root/'runtime'),patch.object(process.config,'load',return_value={'revision':'none','publicRevision':'none','values':{}}),patch.object(process.network,'profile',side_effect=profiles),patch.object(process.network,'provision') as provision:
            process.recovery_context(self.target,self.token,self.run_fake,base=self.jobs,restore_network=True)
            provision.assert_called_once_with(self.target,self.run_fake,recovery_revision='f'*24)
    def test_network_reprovision_preserves_revision_and_firewall_order(self):
        base=self.root/'profiles'; base.mkdir(mode=0o700); folder=base/'portal'; folder.mkdir(mode=0o700); ns=self.root/'netns'; ns.mkdir()
        revision='f'*24
        net.write_private(folder/'profile.json',json.dumps({'revision':revision,'namespace':[1,2],'firewall':'a'*64}).encode())
        net.write_private(folder/'resolv.conf',net.RESOLVER.encode(),0o644)
        calls=[]
        def run(args,**kw):
            calls.append(args)
            if '--property=LoadState' in args: return SimpleNamespace(returncode=1,stdout='LoadState=not-found\n')
            if 'route' in args: return SimpleNamespace(returncode=0,stdout='default via 10.0.2.2 dev tap0\n')
            if 'is-active' in args: return SimpleNamespace(returncode=0,stdout='active\n')
            if 'ruleset' in args: return SimpleNamespace(returncode=0,stdout='{"nftables":[]}')
            return SimpleNamespace(returncode=0,stdout='')
        with patch.object(net,'BASE',base),patch.object(net,'NETNS',ns),patch.object(net,'namespace_identity',return_value=[3,4]),patch.object(net,'resolver_destination',return_value='/etc/resolv.conf'),patch.object(os,'access',return_value=True):
            self.assertTrue(net.provision(self.target,run,recovery_revision=revision)['ready'])
        profile=json.loads((folder/'profile.json').read_text()); self.assertEqual(profile['revision'],revision); self.assertEqual(profile['namespace'],[3,4]); self.assertLess(next(i for i,a in enumerate(calls) if '-f' in a and net.NFT in a),next(i for i,a in enumerate(calls) if a[0]=='/usr/bin/systemd-run'))

    def test_network_reprovision_refuses_existing_namespace(self):
        base=self.root/'profiles'; base.mkdir(mode=0o700); ns=self.root/'netns'; ns.mkdir(); (ns/'als-node-portal').touch()
        with patch.object(net,'BASE',base),patch.object(net,'NETNS',ns):
            with self.assertRaises(HostingError): net.provision(self.target,self.run_fake,recovery_revision='f'*24)
        self.assertFalse(self.calls)

if __name__=='__main__': unittest.main()
