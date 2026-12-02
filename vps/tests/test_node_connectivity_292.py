import json, sys, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'admin'))
import node_connectivity as net

class Connectivity(unittest.TestCase):
    def test_only_seed_not_credentials(self):
        value='mongodb+srv://user:p%40ss@cluster0.abcde.mongodb.net/mydb?retryWrites=true'
        result=net.atlas_target({'MONGODB_URI':value})
        self.assertEqual(result,{'state':'ready','host':'cluster0.abcde.mongodb.net','srv':True})
        self.assertNotIn('p%40ss',json.dumps(result)); self.assertNotIn('mydb',json.dumps(result))
    def test_reject_non_atlas_ports_multi_hosts_and_local(self):
        for uri in ('mongodb://127.0.0.1','mongodb://169.254.169.254','mongodb://abc.mongodb.net.evil.org','mongodb://a.b.mongodb.net:22','mongodb://a.b.mongodb.net,b.b.mongodb.net','mongodb+srv://a.b.mongodb.net:27017'):
            self.assertEqual(net.atlas_target({'MONGODB_URI':uri}),{'state':'unsupported'})
    def test_direct_and_ambiguity(self):
        a='mongodb://a.b.mongodb.net:27017/db'; b='mongodb+srv://other.b.mongodb.net/db'
        self.assertEqual(net.atlas_target({'MONGODB_URI':a})['srv'],False)
        self.assertEqual(net.atlas_target({'MONGODB_URI':a,'MONGO_URI':b})['state'],'ambiguous')
        self.assertEqual(net.atlas_target({})['state'],'not-configured')
    def test_status_uses_only_selected_project(self):
        project=Path('/example/portal')
        with patch.object(net,'read_hosting') as read, patch.object(net.node_config,'load',return_value={'values':{'MONGODB_URI':'mongodb+srv://alice:secret@a.b.mongodb.net','GITHUB_TOKEN':'token'}}) as load:
            result=net.status(project)
            read.assert_called_once_with(project); load.assert_called_once_with(project)
            self.assertEqual(result,{'ok':True,'atlas':{'state':'ready','host':'a.b.mongodb.net','srv':True}})
