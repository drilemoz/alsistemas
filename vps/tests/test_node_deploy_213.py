import json, subprocess, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import node_deploy_cli as cli

class DeploymentDiagnostics(unittest.TestCase):
    def test_fixed_messages_do_not_expose_process_output(self):
        for code,phrase in [('ETARGET','versão de dependência'),('EAI_AGAIN','DNS'),('NO_PUBKEY','assinatura'),('ERESOLVE','Conflito'),('Could not get lock','APT ocupado'),('ENOSPC','Espaço'),('ETIMEDOUT','Conexão externa')]:
            with patch.object(cli,'checked',side_effect=subprocess.CalledProcessError(100,['secret-arg'],output='secret-output',stderr=code+' secret-token')):
                with self.assertRaises(cli.DeployOperationError) as ctx: cli.run_operation('Operação fixa',['ignored'],timeout=10)
            self.assertIn(phrase,str(ctx.exception)); self.assertIn('100',str(ctx.exception)); self.assertNotIn('secret',str(ctx.exception))
    def test_timeout_and_unknown_output(self):
        for error in [subprocess.TimeoutExpired(['secret'],10),subprocess.CalledProcessError(1,['secret'],stderr='secret')]:
            with patch.object(cli,'checked',side_effect=error):
                with self.assertRaises(cli.DeployOperationError) as ctx: cli.run_operation('Lockfile',['ignored'],timeout=10)
            self.assertNotIn('secret',str(ctx.exception)); self.assertIn('Lockfile',str(ctx.exception))
    def test_manifest_outside_private_tmp(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            with patch.object(cli.tempfile,'TemporaryDirectory',return_value=__import__('contextlib').nullcontext(str(root))) as make,patch.object(cli,'_generate_lock',return_value=b'lock') as generate:
                self.assertEqual(cli.generate_lock(json.dumps({'dependencies':{'next':'16.4.6'}}).encode(),Path('/runtime'),root),b'lock')
                self.assertEqual(make.call_args.kwargs['dir'],'/run');self.assertEqual(generate.call_args.args[2],root)
    def test_lock_executor_stays_isolated_and_cleanup_does_not_mask_failure(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            with patch.object(cli,'run_operation',side_effect=cli.DeployOperationError('Lockfile: falha de DNS')) as run,patch.object(cli.subprocess,'run',side_effect=subprocess.TimeoutExpired(['stop'],20)):
                with self.assertRaisesRegex(cli.DeployOperationError,'falha de DNS'):
                    cli._generate_lock(b'{}',Path('/runtime'),root)
            argv=run.call_args.args[1]
            for item in ['--pipe','--wait','--property=DynamicUser=yes','--property=PrivateTmp=yes','--property=NoNewPrivileges=yes','--property=BindReadOnlyPaths='+str(root)+':/mnt']:
                self.assertIn(item,argv)
            self.assertTrue(any('env -i' in arg and '--ignore-scripts' in arg for arg in argv))
if __name__=='__main__': unittest.main()
