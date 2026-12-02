import json, os, sys, tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_network as net
import node_process as preview
from managed_hosting import HostingError

@unittest.skipUnless(os.geteuid()==0,'root-owned network fixtures')
class NetworkTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        self.root=Path(temp.name); self.base=self.root/'profiles'; self.base.mkdir(mode=0o700)
        self.target=self.root/'portal'; self.ns=self.root/'netns'; self.ns.mkdir()
        self.folder=self.base/'portal'; self.calls=[]
        self.mock_identity=patch.object(net,'namespace_identity',return_value=[1,2]); self.mock_identity.start(); self.addCleanup(self.mock_identity.stop)
        self.mock_resolver=patch.object(net,'resolver_destination',return_value='/etc/resolv.conf'); self.mock_resolver.start(); self.addCleanup(self.mock_resolver.stop)
    def runner(self,args,**kwargs):
        self.calls.append(args)
        if 'ruleset' in args: return SimpleNamespace(returncode=0,stdout='{"nftables":[]}')
        if 'is-active' in args: return SimpleNamespace(returncode=0,stdout='active\n')
        return SimpleNamespace(returncode=0,stdout='')
    def create(self):
        self.folder.mkdir(mode=0o700)
        net.write_private(self.folder/'resolv.conf',net.RESOLVER.encode(),0o644)
        data={'revision':'a'*24,'namespace':[1,2],'firewall':net.fingerprint('als-node-portal',self.runner)}
        net.write_private(self.folder/'profile.json',json.dumps(data).encode())
    def profile(self): return net.profile(self.target,self.runner,self.base,self.ns)
    def test_default_isolated_without_system_calls(self):
        self.assertEqual(self.profile(),{'mode':'isolated','ready':True,'revision':'none'}); self.assertEqual(self.calls,[])
    def test_valid_profile_and_explicit_namespace_properties(self):
        self.create(); p=self.profile(); self.assertTrue(p['ready']); self.assertEqual(p['mode'],'external')
        orig=['PrivateNetwork=yes','IPAddressDeny=any','IPAddressAllow=localhost','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6','MemoryMax=512M']
        props=net.properties(p,orig)
        self.assertIn('PrivateNetwork=yes',props); self.assertIn('MemoryMax=512M',props)
        self.assertIn('NetworkNamespacePath='+str(self.ns/'als-node-portal'),props)
        self.assertIn('BindsTo=als-node-egress-portal.service',props)
        self.assertIn('RestrictAddressFamilies=AF_INET AF_INET6',props)
        self.assertNotIn('IPAddressDeny=any',props)
    def test_firewall_change_blocks_and_no_fallback(self):
        self.create()
        with patch.object(net,'fingerprint',return_value='bad'):
            p=self.profile(); self.assertEqual(p['mode'],'external'); self.assertFalse(p['ready'])
            with self.assertRaises(HostingError): net.properties(p,[])
    def test_namespace_change_and_invalid_resolver_block(self):
        self.create()
        with patch.object(net,'namespace_identity',return_value=[1,3]): self.assertFalse(self.profile()['ready'])
        (self.folder/'resolv.conf').write_text('nameserver 127.0.0.53\n'); self.assertFalse(self.profile()['ready'])
    def test_incomplete_or_symlink_profile_fails_closed(self):
        self.folder.mkdir(mode=0o700); self.assertFalse(self.profile()['ready'])
        (self.folder/'profile.json').symlink_to('/etc/passwd'); self.assertFalse(self.profile()['ready'])
    def test_inactive_transport_blocks(self):
        self.create()
        def run(args,**kwargs):
            if 'is-active' in args: return SimpleNamespace(returncode=3,stdout='inactive')
            return self.runner(args,**kwargs)
        self.assertFalse(net.profile(self.target,run,self.base,self.ns)['ready'])
    def test_host_namespace_rejected_and_names_strict(self):
        with self.assertRaises(HostingError): net.identifiers(Path('bad--name'))
        with self.assertRaises(HostingError): net.identifiers(Path('bad;name'))
        self.mock_identity.stop()
        with self.assertRaises((HostingError,OSError)): net.namespace_identity(Path('/proc/1/ns/net'))
    def test_firewall_policy_and_dns(self):
        for network in ('10.0.0.0/8','169.254.0.0/16','127.0.0.0/8','100.64.0.0/10','172.16.0.0/12','192.168.0.0/16','224.0.0.0/4'):
            self.assertIn(network,net.BLOCKED)
        self.assertEqual(net.FIREWALL.count('policy drop'),3)
        self.assertIn('meta nfproto ipv4 tcp dport { 443, 27017 } accept',net.FIREWALL)
        self.assertIn('ip daddr 1.1.1.1 udp dport 53 accept',net.FIREWALL)
        self.assertLess(net.FIREWALL.index('} drop'),net.FIREWALL.index('tcp dport { 443, 27017 }'))
    def test_resolv_symlink_target_does_not_expose_unix(self):
        self.create(); p=self.profile(); p['resolverDestination']='/run/systemd/resolve/stub-resolv.conf'
        props=net.properties(p,['InaccessiblePaths=-/run/systemd -/run/dbus','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6'])
        self.assertIn('RestrictAddressFamilies=AF_INET AF_INET6',props)
        self.assertTrue(any(x.startswith('BindReadOnlyPaths=') and x.endswith(':/run/systemd/resolve/stub-resolv.conf') for x in props))
        self.assertNotIn('InaccessiblePaths=-/run/systemd -/run/dbus',props)
        # Actual executor includes the path between other protected paths.
        props=net.properties(p,['InaccessiblePaths=-/run/dbus -/run/systemd -/run/docker.sock'])
        self.assertIn('InaccessiblePaths=-/run/dbus -/run/systemd/private -/run/systemd/journal -/run/systemd/notify -/run/docker.sock',props)
    def test_provision_installs_firewall_before_transport(self):
        calls=[]
        def run(args,**kwargs):
            calls.append((args,kwargs))
            if '--property=LoadState' in args: return SimpleNamespace(returncode=1,stdout='LoadState=not-found\n')
            if 'route' in args: return SimpleNamespace(returncode=0,stdout='default via 10.0.2.2 dev tap0\n')
            return self.runner(args,**kwargs)
        with patch.object(net,'BASE',self.base),patch.object(net,'NETNS',self.ns),patch.object(os,'access',return_value=True):
            result=net.provision(self.target,run)
        self.assertTrue(result['ready']); self.assertTrue(self.profile()['ready'])
        firewall_index=next(i for i,(args,kw) in enumerate(calls) if '-f' in args and net.NFT in args)
        transport_index=next(i for i,(args,kw) in enumerate(calls) if args[0]=='/usr/bin/systemd-run')
        self.assertLess(firewall_index,transport_index); self.assertEqual(calls[firewall_index][1]['input'],net.FIREWALL)
        self.assertIn('--disable-host-loopback',calls[transport_index][0]); self.assertIn('--disable-dns',calls[transport_index][0])
    def test_firewall_failure_never_starts_transport(self):
        def run(args,**kwargs):
            if '--property=LoadState' in args: return SimpleNamespace(returncode=1,stdout='LoadState=not-found\n')
            if '-f' in args and net.NFT in args: return SimpleNamespace(returncode=1,stdout='')
            if args[0]=='/usr/bin/systemd-run': self.fail('transport started before firewall')
            return self.runner(args,**kwargs)
        with patch.object(net,'BASE',self.base),patch.object(net,'NETNS',self.ns),patch.object(os,'access',return_value=True):
            with self.assertRaises(HostingError): net.provision(self.target,run)
        self.assertFalse(self.folder.exists()); self.assertTrue(any('delete' in args for args in self.calls))
