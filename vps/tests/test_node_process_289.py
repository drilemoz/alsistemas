import json, os, sys, tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_process as preview
import node_dependencies as deps
from managed_hosting import HostingError

@unittest.skipUnless(os.geteuid()==0,'root-owned test fixtures')
class ProcessTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name); self.jobs=self.root/'jobs'; self.jobs.mkdir(mode=0o700); self.target=self.root/'portal'
        self.plan={'state':'prepared','technology':'nextjs','runtimeMajor':22,'sha256':'a'*64,'blockers':[]}
        self.dep='b'*24; self.build='c'*24
        self.record(self.dep,'deps',isolationVersion=2)
        self.record(self.build,'build',dependencyJob=self.dep)
        for obj,name,value in [(preview,'candidate_status',self.plan),(preview,'runtime_path',self.root/'runtime/22'),(preview,'unit_status','installed')]:
            p=patch.object(obj,name,return_value=value); p.start(); self.addCleanup(p.stop)
    def record(self,token,kind,project='portal',**extra):
        folder=self.jobs/token; folder.mkdir(mode=0o700); p=folder/'job.json'
        p.write_text(json.dumps(dict(id=token,kind=kind,project=project,sha256='a'*64,created=len(list(self.jobs.iterdir())),**extra))); p.chmod(0o600)
    def test_start_is_isolated_and_bound(self):
        calls=[]
        def run(args,**kw): calls.append(args); return SimpleNamespace(returncode=0)
        with patch.object(Path,'read_text',autospec=True,side_effect=lambda p,*a,**k:'MemAvailable: 2097152 kB\n' if str(p)=='/proc/meminfo' else p.read_bytes().decode()):
            r=preview.start(self.target,run,base=self.jobs)
        self.assertEqual(r['port'],41000); self.assertFalse(r['published']); self.assertEqual(len(calls),1)
        args=calls[0]
        for prop in ['PrivateNetwork=yes','IPAddressDeny=any','DynamicUser=yes','User='+deps.build_user(self.dep),'NoNewPrivileges=yes','MemoryMax=512M','StateDirectory='+deps.unit_name(self.dep)]: self.assertIn('--property='+prop,args)
        self.assertEqual(args[-3:],[self.build,'nextjs','41000']); self.assertIn('127.0.0.1',preview.COMMAND)
        self.assertEqual(json.loads((self.jobs/r['job']/'job.json').read_text())['buildJob'],self.build)
    def test_build_required_and_stale_stop_allowed(self):
        self.assertTrue(preview.status(self.target,base=self.jobs)['canStart'])
        self.record('d'*24,'preview',buildJob=self.build,port=41000)
        self.plan['sha256']='e'*64
        with patch.object(preview,'process_info',return_value={'state':'running'}):
            info=preview.status(self.target,base=self.jobs)
            self.assertTrue(info['stale']); self.assertTrue(info['canStop']); self.assertFalse(info['canRestart']); self.assertFalse(info['canStart'])
            calls=[]
            preview.control(self.target,'stop',lambda args,**kw:(calls.append(args) or SimpleNamespace(returncode=0)),base=self.jobs)
            self.assertEqual(calls[0],['/usr/bin/systemctl','stop','--no-block','als-node-preview-'+'d'*24+'.service'])
            with self.assertRaises(HostingError): preview.control(self.target,'restart',base=self.jobs)
    def test_other_active_preview_blocks_start(self):
        self.record('d'*24,'preview','other',buildJob='e'*24,port=41000)
        with patch.object(preview,'process_info',return_value={'state':'running'}):
            with self.assertRaisesRegex(HostingError,'outra prévia'): preview.start(self.target,base=self.jobs)
    def test_current_restart_and_metrics(self):
        self.record('d'*24,'preview',buildJob=self.build,port=41000)
        calls=[]
        def run(args,**kw):
            calls.append(args); return SimpleNamespace(returncode=0,stdout='LoadState=loaded\nActiveState=active\nSubState=running\nJob=0\nMainPID=22\nMemoryCurrent=1024\nCPUUsageNSec=2000\nTasksCurrent=4\nNRestarts=0\n')
        info=preview.status(self.target,run,base=self.jobs)
        self.assertTrue(info['canRestart']); self.assertEqual(info['memoryBytes'],1024); self.assertEqual(info['cpuUsageNs'],2000)
        preview.control(self.target,'restart',run,base=self.jobs); self.assertEqual(calls[-1][1],'restart'); self.assertEqual(len(list(self.jobs.iterdir())),3)
    def test_logs_bound_to_project_even_after_candidate_change(self):
        self.record('d'*24,'preview',buildJob=self.build,port=41000)
        self.record('e'*24,'preview','other',buildJob=self.build,port=41001)
        self.plan['sha256']='f'*64
        def run(args,**kw):
            self.assertIn('--unit=als-node-preview-'+'d'*24+'.service',args)
            return SimpleNamespace(returncode=0,stdout='\x1b[31mHTTP local: 200\x1b[0m\n')
        with patch.object(deps,'candidate_status',return_value=self.plan): self.assertEqual(preview.logs(self.target,run,base=self.jobs)['lines'],['HTTP local: 200'])
    def test_unknown_unit_is_not_ready(self):
        self.assertEqual(preview.process_info('d'*24,lambda *a,**k:SimpleNamespace(returncode=1,stdout='LoadState=not-found\n'))['state'],'unknown')

    def test_runtime_config_bound_and_logs_protected(self):
        env=self.root/'env'; env.mkdir(mode=0o700)
        with patch.object(preview.config,'BASE',env), patch.object(Path,'read_text',autospec=True,side_effect=lambda p,*a,**k:'MemAvailable: 2097152 kB\n' if str(p)=='/proc/meminfo' else p.read_bytes().decode()):
            settings=preview.config.save(self.target,'set','APP_SECRET','private-token')
            calls=[]
            def run(args,**kw): calls.append(args); return SimpleNamespace(returncode=0)
            result=preview.start(self.target,run,base=self.jobs)
            args=calls[-1]; self.assertNotIn('private-token',' '.join(args))
            self.assertIn('--property=LoadCredential=als-app-config:'+str(env/'portal.json'),args)
            self.assertIn('--property=StandardOutput=null',args)
            job=json.loads((self.jobs/result['job']/'job.json').read_text())
            self.assertEqual(job['configRevision'],settings['revision']); self.assertTrue(job['logsSuppressed'])
            self.assertNotIn('private-token',json.dumps(job))
            with patch.object(deps,'candidate_status',return_value=self.plan):
                self.assertEqual(preview.logs(self.target,lambda *a,**k:self.fail('journal must not be queried'),base=self.jobs)['state'],'protected')
            with patch.object(preview,'process_info',return_value={'state':'running'}):
                self.assertTrue(preview.status(self.target,base=self.jobs)['canRestart'])
                preview.config.save(self.target,'set','APP_SECRET','new-value')
                info=preview.status(self.target,base=self.jobs)
                self.assertTrue(info['stale']); self.assertTrue(info['canStop']); self.assertFalse(info['canRestart'])
    def test_network_profile_revision_and_fail_closed(self):
        network={'mode':'external','ready':True,'revision':'f'*24,'namespace':'/run/netns/als-node-portal','unit':'als-node-egress-portal.service','resolver':'/var/lib/alsistemas-node-network/portal/resolv.conf','resolverDestination':'/etc/resolv.conf'}
        calls=[]
        def run(args,**kw): calls.append(args); return SimpleNamespace(returncode=0)
        with patch.object(preview.network,'profile',return_value=network), patch.object(Path,'read_text',autospec=True,side_effect=lambda p,*a,**k:'MemAvailable: 2097152 kB\n' if str(p)=='/proc/meminfo' else p.read_bytes().decode()):
            result=preview.start(self.target,run,base=self.jobs)
        self.assertEqual(result['networkMode'],'external')
        self.assertIn('--property=NetworkNamespacePath=/run/netns/als-node-portal',calls[0])
        self.assertNotIn('--property=IPAddressDeny=any',calls[0])
        job=json.loads((self.jobs/result['job']/'job.json').read_text()); self.assertEqual(job['networkRevision'],'f'*24)
        bad={'mode':'external','ready':False,'revision':'invalid','reason':'Perfil inválido'}
        with patch.object(preview.network,'profile',return_value=bad),patch.object(preview,'process_info',return_value={'state':'stopped'}):
            info=preview.status(self.target,base=self.jobs); self.assertFalse(info['canStart']); self.assertTrue(info['stale'])
            with self.assertRaises(HostingError): preview.start(self.target,base=self.jobs)
