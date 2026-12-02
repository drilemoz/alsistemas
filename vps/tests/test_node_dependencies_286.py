import json,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_dependencies as deps
from managed_hosting import HostingError

class Dependencies(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name); self.jobs=self.root/'jobs'; self.jobs.mkdir(mode=0o700)
        self.target=self.root/'portal'; self.source=self.target/'.als-node-candidate/source'; self.source.mkdir(parents=True)
        self.plan={'state':'prepared','runtimeMajor':22,'sha256':'a'*64,'blockers':[]}
        self.manifest={'dependencies':{'next':'^15.0.0'},'scripts':{'preinstall':'touch SHOULD_NOT_RUN'}}
        self.lock={'lockfileVersion':3,'packages':{'':{'dependencies':self.manifest['dependencies']}}}
        self.write()
        for name,value in [('candidate_status',self.plan),('runtime_path',self.root/'runtime/22')]:
            p=patch.object(deps,name,return_value=value); p.start(); self.addCleanup(p.stop)
        p=patch.object(deps,'job_root',side_effect=lambda base:base); p.start(); self.addCleanup(p.stop)
    def write(self):
        (self.source/'package.json').write_text(json.dumps(self.manifest)); (self.source/'package-lock.json').write_text(json.dumps(self.lock))
    def test_spec_policy(self):
        deps.validate_specs(self.source)
        for spec in ['file:../x','git+https://example.org/x','https://example.org/a.tgz','npm:other@1','workspace:*']:
            self.manifest['dependencies']['next']=spec; self.write()
            with self.assertRaises(HostingError): deps.validate_specs(self.source)
        self.manifest['dependencies']['next']='^15.0.0'; self.manifest['workspaces']=['x']; self.write()
        with self.assertRaises(HostingError): deps.validate_specs(self.source)
    def test_status_states(self):
        for active,sub,result,expected in [('activating','start','success','running'),('active','exited','success','installed'),('failed','failed','exit-code','failed'),('inactive','dead','success','unknown')]:
            out=f'LoadState=loaded\nActiveState={active}\nSubState={sub}\nResult={result}\n'
            self.assertEqual(deps.unit_status('a'*24,lambda *a,**k:SimpleNamespace(stdout=out,returncode=0)),expected)
        self.assertEqual(deps.unit_status('a'*24,lambda *a,**k:SimpleNamespace(stdout='LoadState=not-found\n',returncode=1)),'unknown')
        with self.assertRaises(HostingError): deps.unit_status('a'*24,lambda *a,**k:SimpleNamespace(stdout='',returncode=1))
    def test_missing_runtime_and_lock_block_start(self):
        with patch.object(deps,'runtime_path',return_value=None):
            result=deps.status(self.target,base=self.jobs)
            self.assertFalse(result['canInstall']); self.assertFalse(result['runtimeReady'])
            with self.assertRaises(HostingError): deps.start(self.target,base=self.jobs)
        self.lock['lockfileVersion']=2; self.write()
        self.assertFalse(deps.status(self.target,base=self.jobs)['canInstall'])
    def test_start_uses_unprivileged_fixed_command_and_snapshot(self):
        calls=[]
        def run(args,**kwargs):
            calls.append(args); return SimpleNamespace(stdout='',returncode=0)
        with patch.object(deps.shutil,'disk_usage',return_value=SimpleNamespace(free=10*1024**3)),patch.object(Path,'read_text',autospec=True,side_effect=lambda p,*a,**k: 'MemAvailable: 1048576 kB\n' if str(p)=='/proc/meminfo' else p.read_bytes().decode('utf-8')):
            result=deps.start(self.target,run,base=self.jobs)
        self.assertEqual(result['state'],'queued'); self.assertFalse(result['published']); self.assertEqual(len(calls),1)
        args=calls[0]; self.assertEqual(args[0],'/usr/bin/systemd-run'); self.assertIn('--expand-environment=no',args)
        for prop in ['DynamicUser=yes','NoNewPrivileges=yes','ProtectSystem=strict','MemoryMax=768M','TimeoutStartSec=600']:
            self.assertIn('--property='+prop,args)
        self.assertIn('ci --ignore-scripts',deps.COMMAND); self.assertNotIn('SHOULD_NOT_RUN',' '.join(args))
        snapshot=self.jobs/result['job']/'input'; self.assertEqual({p.name for p in snapshot.iterdir()},{'package.json','package-lock.json'})
        self.assertEqual(json.loads((snapshot/'package.json').read_text()),self.manifest)
        self.assertFalse((self.target/'public').exists())
    def test_one_installation_at_a_time(self):
        other={'id':'b'*24,'project':'other','sha256':'b'*64,'created':1}
        with patch.object(deps,'records',return_value=[other]),patch.object(deps,'unit_status',return_value='running'):
            with self.assertRaisesRegex(HostingError,'Outra instalação'): deps.start(self.target,base=self.jobs)

class RuntimePolicy(unittest.TestCase):
    def test_reject_missing_and_symlink(self):
        with tempfile.TemporaryDirectory() as t:
            base=Path(t)/'runtimes'; base.mkdir(); self.assertIsNone(deps.runtime_path(20,base)); self.assertIsNone(deps.runtime_path(22,base))
            (base/'22').symlink_to(base,target_is_directory=True); self.assertIsNone(deps.runtime_path(22,base))
