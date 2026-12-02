import json, os, sys, tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_build as build
import node_dependencies as deps
from managed_hosting import HostingError

@unittest.skipUnless(os.geteuid()==0,'root-owned test fixtures')
class Build(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name); self.jobs=self.root/'jobs'; self.jobs.mkdir(mode=0o700)
        self.target=self.root/'portal'; self.source=self.target/'.als-node-candidate/source'; self.source.mkdir(parents=True,mode=0o700)
        self.plan={'state':'prepared','runtimeMajor':22,'technology':'nextjs','sha256':'a'*64,'blockers':[]}
        self.token='b'*24; dep=self.jobs/self.token; dep.mkdir(mode=0o700); (dep/'input').mkdir()
        self.record={'id':self.token,'project':'portal','sha256':'a'*64,'created':1,'kind':'deps','isolationVersion':2}
        self.write_record(dep,self.record)
        for name,data in [('package.json',{'scripts':{'build':'next build'}}),('package-lock.json',{'lockfileVersion':3,'packages':{'':{}}})]:
            for folder in (self.source,dep/'input'): (folder/name).write_text(json.dumps(data))
        (self.source/'app').mkdir(); (self.source/'app/page.js').write_text('export default 1')
        for obj,name,value in [(build,'candidate_status',self.plan),(build,'runtime_path',self.root/'runtime/22'),(build,'unit_status','installed'),(build.shutil,'disk_usage',SimpleNamespace(free=10*1024**3))]:
            p=patch.object(obj,name,return_value=value); p.start(); self.addCleanup(p.stop)
    def write_record(self,folder,record):
        p=folder/'job.json';p.write_text(json.dumps(record));p.chmod(0o600)
    def test_build_requires_current_install_and_supported_technology(self):
        self.assertTrue(build.status(self.target,base=self.jobs)['canBuild'])
        self.plan['technology']='nodejs'; self.assertTrue(build.status(self.target,base=self.jobs)['canBuild'])
        self.plan['technology']='unknown'; self.assertFalse(build.status(self.target,base=self.jobs)['canBuild'])
        self.plan['technology']='nextjs'; self.record.pop('isolationVersion'); self.write_record(self.jobs/self.token,self.record)
        self.assertIn('Reinstale', ' '.join(build.status(self.target,base=self.jobs)['reasons']))
        self.record['isolationVersion']=2; self.write_record(self.jobs/self.token,self.record)
        self.plan['sha256']='c'*64; self.assertFalse(build.status(self.target,base=self.jobs)['canBuild'])
    def test_start_is_offline_unprivileged_private_and_version_bound(self):
        calls=[]
        def run(args,**kwargs): calls.append(args); return SimpleNamespace(returncode=0)
        with patch.object(Path,'read_text',autospec=True,side_effect=lambda p,*a,**k: 'MemAvailable: 2097152 kB\n' if str(p)=='/proc/meminfo' else p.read_bytes().decode()):
            result=build.start(self.target,run,base=self.jobs)
        self.assertEqual(result['state'],'queued'); self.assertFalse(result['published']); self.assertEqual(len(calls),1)
        args=calls[0]
        for prop in ['DynamicUser=yes','User='+deps.build_user(self.token),'PrivateNetwork=yes','IPAddressDeny=any','MemoryMax=1024M','NoNewPrivileges=yes','StateDirectory='+deps.unit_name(self.token)]: self.assertIn('--property='+prop,args)
        self.assertIn('--expand-environment=no',args); self.assertIn('run build',build.COMMAND); self.assertIn('.next/BUILD_ID',build.COMMAND);self.assertIn('dist/index.html',build.COMMAND)
        folder=self.jobs/result['job']; self.assertEqual((folder/'source/app/page.js').read_text(),'export default 1'); self.assertEqual(json.loads((folder/'job.json').read_text())['dependencyJob'],self.token); self.assertFalse((self.target/'public').exists())
        self.assertEqual(build.status(self.target,base=self.jobs)['state'],'built')
        self.assertFalse(build.status(self.target,base=self.jobs)['canBuild'])
    def test_snapshot_refuses_symlink_and_hardlink(self):
        (self.source/'link').symlink_to('/etc/passwd')
        with self.assertRaises((OSError,HostingError)): build.snapshot_source(self.source,self.root/'bad')
        (self.source/'link').unlink(); os.link(self.source/'package.json',self.source/'link')
        with self.assertRaises(HostingError): build.snapshot_source(self.source,self.root/'bad2')
    def test_manifest_change_rejected_and_record_removed(self):
        (self.source/'package.json').write_text('{"scripts":{"build":"other"}}')
        with patch.object(Path,'read_text',autospec=True,side_effect=lambda p,*a,**k: 'MemAvailable: 2097152 kB\n' if str(p)=='/proc/meminfo' else p.read_bytes().decode()):
            with self.assertRaisesRegex(HostingError,'Manifesto alterado'): build.start(self.target,base=self.jobs)
        self.assertEqual(len(list(self.jobs.iterdir())),1)
    def test_running_task_blocks_build(self):
        other=self.jobs/('c'*24); other.mkdir(mode=0o700); self.write_record(other,{'id':other.name,'kind':'build','project':'other','sha256':'d'*64,'created':2})
        with patch.object(build,'unit_status',side_effect=lambda token,*a: 'running' if token==other.name else 'installed'):
            with self.assertRaisesRegex(HostingError,'Outra instalação ou compilação'): build.start(self.target,base=self.jobs)
    def test_build_logs_do_not_read_other_projects(self):
        other=self.jobs/('c'*24); other.mkdir(mode=0o700); self.write_record(other,{'id':other.name,'kind':'build','project':'other','sha256':'a'*64,'created':2})
        with patch.object(deps,'candidate_status',return_value=self.plan):
            self.assertEqual(deps.logs(self.target,base=self.jobs,kind='build')['state'],'empty')
            local=self.jobs/('d'*24);local.mkdir(mode=0o700);self.write_record(local,{'id':local.name,'kind':'build','project':'portal','sha256':'a'*64,'created':3})
            def run(args,**kwargs):
                self.assertIn('--unit=als-node-build-'+local.name+'.service',args)
                return SimpleNamespace(returncode=0,stdout='\x1b[31mhello\x1b[0m\n')
            self.assertEqual(deps.logs(self.target,run,base=self.jobs,kind='build')['lines'],['hello'])

    def test_public_config_change_requires_build_and_private_value_is_not_forwarded(self):
        from node_config import save
        env=self.root/'env'; env.mkdir(mode=0o700)
        with patch.object(build.config,'BASE',env), patch.object(Path,'read_text',autospec=True,side_effect=lambda p,*a,**k:'MemAvailable: 2097152 kB\n' if str(p)=='/proc/meminfo' else p.read_bytes().decode()):
            save(self.target,'set','APP_SECRET','do-not-forward')
            calls=[]
            def run(args,**kw): calls.append(args); return SimpleNamespace(returncode=0)
            first=build.start(self.target,run,base=self.jobs)
            self.assertFalse(any('LoadCredential=' in arg for arg in calls[-1]))
            self.assertFalse(build.status(self.target,base=self.jobs)['canBuild'])
            save(self.target,'set','NEXT_PUBLIC_SITE','public-site')
            self.assertTrue(build.status(self.target,base=self.jobs)['canBuild'])
            second=build.start(self.target,run,base=self.jobs)
            snap=self.jobs/second['job']/'public-config.json'
            self.assertIn('--property=LoadCredential=als-app-config:'+str(snap),calls[-1])
            self.assertEqual(json.loads(snap.read_text()),{'values':{'NEXT_PUBLIC_SITE':'public-site'}})
            self.assertNotIn('do-not-forward',' '.join(calls[-1]))
            self.assertNotEqual(first['job'],second['job'])
