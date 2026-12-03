import importlib.util
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).parents[2]
spec = importlib.util.spec_from_file_location('panel_guard_302', ROOT / 'vps/admin/panel_guard.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)


class PanelGuardTests(unittest.TestCase):
    def test_preflight_runs_real_transient_unit_command(self):
        with patch.object(g, 'cgroup_state', return_value={'cgroupFilesystem': 'cgroup2'}), patch.object(g, 'run', return_value=subprocess.CompletedProcess([], 0, '', '')) as run:
            self.assertEqual(g.preflight()['probeExitCode'], 0)
            args = run.call_args.args[0]
            self.assertIn('--wait', args)
            self.assertIn('--collect', args)
            self.assertIn('--property=Slice=system.slice', args)
            self.assertEqual(args[-1], '/usr/bin/true')

    def test_preflight_failure_safe_diagnostics(self):
        with patch.object(g, 'cgroup_state', return_value={}), patch.object(g, 'run', return_value=subprocess.CompletedProcess([], 219, '', 'status=219/CGROUP SECRET')):
            with self.assertRaises(g.GuardError) as ctx: g.preflight()
            self.assertTrue(ctx.exception.details['probeCgroupFailure219'])
            self.assertNotIn('SECRET', str(ctx.exception))

    def test_preflight_timeout_blocks(self):
        with patch.object(g, 'cgroup_state', return_value={}), patch.object(g, 'run', side_effect=subprocess.TimeoutExpired('probe', 25)):
            with self.assertRaises(g.GuardError) as ctx: g.preflight()
            self.assertEqual(ctx.exception.details['probeError'], 'TimeoutExpired')

    def test_cgroup219_detected_before_health(self):
        with patch.object(g, 'service_state', return_value={'ActiveState': 'activating', 'ExecMainCode': '1', 'ExecMainStatus': '219'}), patch.object(g, 'cgroup_state', return_value={}), patch.object(g, 'healthy') as health:
            with self.assertRaisesRegex(g.GuardError, '219/CGROUP'): g.wait_ready('3.0.2')
            health.assert_not_called()

    def test_active_correct_version_success(self):
        with patch.object(g, 'service_state', return_value={'ActiveState': 'active'}), patch.object(g, 'healthy', return_value=True) as health:
            g.wait_ready('3.0.2')
            health.assert_called_once_with('3.0.2')

    def test_failed_service_not_accepted_even_if_api_answers(self):
        with patch.object(g, 'service_state', return_value={'ActiveState': 'failed'}), patch.object(g, 'healthy', return_value=True) as health, patch.object(g, 'diagnostic', return_value={}):
            with self.assertRaises(g.GuardError): g.wait_ready('3.0.2')
            health.assert_not_called()

    def test_installer_order_and_limits(self):
        script = (ROOT / 'instalar.sh').read_text()
        self.assertLess(script.index('"$GUARD" preflight'), script.index('core_switch.py" stage'))
        self.assertIn('StartLimitIntervalSec=90\nStartLimitBurst=3', script)
        self.assertIn('cp -p "$PREVIOUS_UNIT" "$PANEL_UNIT"', script)
        self.assertIn('"$GUARD" ready "$PREVIOUS_VERSION"', script)
        self.assertIn('systemctl stop alsistemas-vps', script)
        self.assertNotIn('sudo reboot', script)
