import sys, unittest, subprocess
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_dependencies as deps
import node_deploy_cli as cli
import node_deploy_job as job

class DeploymentMonitor(unittest.TestCase):
    def test_journal_codes_no_arbitrary_output(self):
        raw='npm error code EAI_AGAIN\nhttps://user:secret@registry.invalid\nTOKEN=super-secret\nMain process exited, code=exited, status=1/FAILURE\nFailed with result \'exit-code\'.\n'
        result=deps.journal_diagnostic(raw)
        self.assertEqual({x['code'] for x in result},{'EAI_AGAIN','EXIT_1','SYSTEMD_EXIT_CODE'})
        self.assertNotIn('secret',str(result));self.assertNotIn('registry.invalid',str(result))
        self.assertEqual(deps.journal_diagnostic('unclassified private content'),[])
        self.assertIn('OOM',[x['code'] for x in deps.journal_diagnostic('Killed by OOM killer')])
    def test_journal_return_has_structured_diagnostic(self):
        items=[{'project':'portal','sha256':'a','id':'d'*24}]
        with patch.object(deps,'candidate_status',return_value={'sha256':'a'}),patch.object(deps,'records',return_value=items):
            result=deps.logs(Path('/fake/portal'),lambda *a,**k:SimpleNamespace(returncode=0,stdout='npm error code EUSAGE\n'))
        self.assertEqual(result['job'],'d'*24);self.assertEqual(result['diagnostic'][0]['code'],'EUSAGE')
    def test_failed_task_persisted_with_timestamp_and_id(self):
        initial={'ok':True,'state':'queued','step':0,'id':'b'*24,'sha256':'a'*64,'boot':job.boot_id(),'domain':'apps.example.org'}
        helper=SimpleNamespace(valid_name=lambda n:n,TaskError=type('TaskError',(Exception,),{}))
        writes=[]
        def deploy(*args):
            cli.progress('1/6 HTTPS');cli.progress('3/6 Instalando dependências')
            with patch.object(deps,'unit_status',return_value='failed'): cli.wait_job('d'*24,'deps',10)
        with patch.object(cli,'load_helper',return_value=helper),patch.object(job,'read',return_value=initial),patch.object(job,'write',side_effect=lambda n,d:writes.append(dict(d))),patch.object(cli,'deploy',side_effect=deploy),patch.object(cli,'progress'):
            self.assertEqual(job.worker('portal','b'*24),1)
        self.assertEqual(writes[-1]['taskId'],'d'*24);self.assertEqual(writes[-1]['taskKind'],'deps');self.assertEqual(writes[-1]['step'],3)
        self.assertIn('3',writes[-1]['stageStarted']);self.assertNotIn('journalctl',writes[-1]['message'])
