import json, os, sys, tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_proxy as proxy
import helper
from managed_hosting import HostingError

@unittest.skipUnless(os.geteuid()==0,'root-owned fixtures')
class ProxyTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup)
        self.root=Path(t.name); self.target=self.root/'portal'; self.target.mkdir()
        (self.target/'.alsistemas.json').write_text(json.dumps({'managedBy':'AL Sistemas','type':'static','hosting':True,'domain':'portal.example.com'}))
        self.a=self.root/'available'; self.a.mkdir(); self.e=self.root/'enabled'; self.e.mkdir(); self.u=self.root/'units'; self.u.mkdir()
        self.conf=self.a/'als-portal.conf'; self.before=helper.nginx_config('portal','portal.example.com','static',self.root,hosting=True,tls=True)
        self.conf.write_text(self.before); (self.e/self.conf.name).symlink_to(self.conf)
        self.token='a'*24; self.proc={'state':'running','canRestart':True,'stale':False,'job':self.token,'port':41000}
        for name,val in [('process_status',self.proc),('candidate_status',{'technology':'nextjs'}),('process_info',{'state':'running'})]:
            p=patch.object(proxy,name,return_value=val); p.start(); self.addCleanup(p.stop)
        self.calls=[]
    def fake_run(self,args,**kw):
        self.calls.append(args)
        return SimpleNamespace(returncode=0,stdout='200' if args[0]=='/usr/bin/curl' else 'LoadState=not-found' if args[:2]==['/usr/bin/systemctl','show'] else '',stderr='')
    def control(self,op,runner=None): return proxy.control(self.target,op,self.a,self.e,helper.nginx_config,helper.atomic_config,runner or self.fake_run,self.u)
    def test_publish_and_restore(self):
        r=self.control('publish'); self.assertTrue(r['published']); self.assertIn('proxy_pass http://unix:',self.conf.read_text()); self.assertIn('return 308 https://',self.conf.read_text()); self.assertEqual(len(list(self.u.iterdir())),2)
        self.assertTrue(proxy.status(self.target,self.a,self.e,helper.nginx_config,self.fake_run)['canRestore'])
        self.assertFalse(self.control('restore')['published']); self.assertEqual(self.conf.read_text(),self.before); self.assertFalse(list(self.u.iterdir()))
    def test_requires_https_and_current_build(self):
        self.conf.write_text(helper.nginx_config('portal','portal.example.com','static',self.root,hosting=True)); self.assertRaisesRegex(HostingError,'HTTPS',self.control,'publish')
        self.conf.write_text(self.before); self.proc['stale']=True; self.assertRaisesRegex(HostingError,'prévia',self.control,'publish'); self.assertFalse(self.calls)
    def test_external_config_refused(self):
        self.conf.write_text(self.before+'# custom\n'); self.assertRaisesRegex(HostingError,'personalizada',self.control,'publish'); self.assertFalse(self.calls)
    def test_health_failure_keeps_original(self):
        def run(args,**kw):
            r=self.fake_run(args,**kw)
            if args[0]=='/usr/bin/curl': r.stdout='500'
            return r
        self.assertRaisesRegex(HostingError,'HTTP',self.control,'publish',run); self.assertEqual(self.conf.read_text(),self.before); self.assertFalse(list(self.u.iterdir()))
    def test_nginx_rejects_and_restores(self):
        def run(args,**kw):
            r=self.fake_run(args,**kw)
            if args==['/usr/sbin/nginx','-t'] and self.conf.read_text()!=self.before: r.returncode=1
            return r
        self.assertRaisesRegex(HostingError,'restaurada',self.control,'publish',run); self.assertEqual(self.conf.read_text(),self.before); self.assertFalse(list(self.u.iterdir()))
    def test_restore_after_reboot(self):
        self.conf.write_text(proxy.render('portal','portal.example.com',self.token)); self.assertFalse(self.control('restore')['published']); self.assertEqual(self.conf.read_text(),self.before)
    def test_socket_units_are_restricted(self):
        name,files=proxy.proxy_units(self.token,41000); s=files[name+'.service']; sock=files[name+'.socket']; self.assertIn('JoinsNamespaceOf=als-node-preview-',s); self.assertIn('PrivateNetwork=yes',s); self.assertIn('IPAddressDeny=any',s); self.assertIn('SocketMode=0660',sock); self.assertIn('SocketGroup=www-data',sock)
        for token,port in [('bad',41000),(self.token,22),(self.token,'41000')]: self.assertRaises(HostingError,proxy.proxy_units,token,port)
    def test_guard_prevents_mutation_while_published(self):
        self.conf.write_text(proxy.render('portal','portal.example.com',self.token))
        for action in ('node_process_stop','node_process_restart','node_build_start','publish_project_zip'):
            with self.assertRaisesRegex(helper.TaskError,'Restaure'): helper.execute_task({'action':action,'name':'portal'},self.root,self.a,self.e,self.fake_run)

    def test_restore_available_even_if_process_query_fails(self):
        self.conf.write_text(proxy.render('portal','portal.example.com',self.token))
        with patch.object(proxy,'process_info',side_effect=HostingError('systemd offline')):
            result=proxy.status(self.target,self.a,self.e,helper.nginx_config,self.fake_run)
        self.assertTrue(result['canRestore']); self.assertEqual(result['processState'],'unknown')
    def test_existing_unit_never_overwritten(self):
        unit=self.u/('als-node-proxy-'+self.token+'.service'); unit.write_text('external')
        self.assertRaisesRegex(HostingError,'ocupado',self.control,'publish')
        self.assertEqual(unit.read_text(),'external'); self.assertEqual(self.conf.read_text(),self.before)
        self.assertFalse(any(c[:2]==['/usr/bin/systemctl','stop'] for c in self.calls))
