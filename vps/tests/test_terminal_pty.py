import os
import re
import pwd
import socket
import struct
import shutil
import importlib.util
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

SCRIPT=Path(__file__).resolve().parents[1]/'src'/'terminal_pty.py'

class TerminalPtyTests(unittest.TestCase):
    def test_resize_frame_split_and_invalid_bounds(self):
        spec=importlib.util.spec_from_file_location('terminal_pty',SCRIPT)
        mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
        pending=bytearray();sizes=[];resize=lambda cols,rows:sizes.append((cols,rows))
        self.assertEqual(mod.decode_input(pending,b'a\xff\x00',resize),b'a')
        self.assertEqual(mod.decode_input(pending,b'\x28\x00\x14b',resize),b'b')
        self.assertEqual(sizes,[(40,20)])
        self.assertEqual(mod.decode_input(pending,b'\xff'+struct.pack('!HH',1,500)+b'c',resize),b'c')
        self.assertEqual(sizes,[(40,20)])

    def test_real_bash_and_interrupt(self):
        with tempfile.TemporaryDirectory() as home:
            kwargs={}
            if os.geteuid()==0:
                user=pwd.getpwnam('nobody');os.chown(home,user.pw_uid,user.pw_gid)
                kwargs={'user':user.pw_uid,'group':user.pw_gid,'extra_groups':[]}
            client,server=socket.socketpair()
            client.settimeout(10)
            p=subprocess.Popen(['/usr/bin/python3',str(SCRIPT)],stdin=server,stdout=server,stderr=subprocess.PIPE,env={'STATE_DIRECTORY':home},**kwargs)
            server.close()
            data=b''
            def read_until(expected):
                nonlocal data
                deadline=time.monotonic()+10
                while expected not in data and time.monotonic()<deadline:
                    client.settimeout(max(.01,deadline-time.monotonic()))
                    try: chunk=client.recv(8192)
                    except TimeoutError: self.fail(f"Timeout esperando {expected!r}, saída: {data[-3000:]!r}")
                    if not chunk:break
                    data+=chunk
                self.assertIn(expected,data)
                end=data.index(expected)+len(expected)
                consumed,data=data[:end],data[end:]
                return consumed
            def prompt():
                read_until(b'vps:')
                read_until(b'$ ')

            try:
                prompt()
                client.sendall(b'cd /tmp\n');read_until(b'vps:');short=read_until(b'$ ')
                self.assertIn(b'tmp',short);self.assertNotIn(b'/tmp',short)
                client.sendall(b'pwd\n');read_until(b'/tmp\r\n\x1b[?2004h');prompt()
                client.sendall(b'printf "%s\\n" "$((17+25))"\n')
                read_until(b'42\r\n\x1b[?2004h');prompt()
                client.sendall(b'\xff'+struct.pack('!HH',42,18));prompt()
                client.sendall(b'stty size\n');read_until(b'18 42\r\n\x1b[?2004h');prompt()
                client.sendall(b"python3 -c 'import signal,time; signal.signal(signal.SIGINT,signal.SIG_DFL); print(\"READY\",flush=True); time.sleep(60)'\n");read_until(b'READY\r\n');client.sendall(b'\x03')
                prompt()
                client.sendall(b'echo $?\n');read_until(b'130\r\n\x1b[?2004h');prompt()
                # At the prompt Ctrl+C must cancel the line without executing it.
                client.sendall(b'echo CANCELLED_LINE');read_until(b'echo CANCELLED_LINE')
                client.sendall(b'\x03');prompt()
                client.sendall(b'echo $?\n');read_until(b'130\r\n\x1b[?2004h');prompt()
                # Programs in raw mode must receive the byte, not an imposed signal.
                client.sendall(b"python3 -c 'import os,tty,termios; old=termios.tcgetattr(0); tty.setraw(0); print(\"RAW_READY\",flush=True); value=os.read(0,1); termios.tcsetattr(0,termios.TCSANOW,old); print(\"BYTE=\"+str(ord(value)),flush=True)'\n")
                read_until(b'RAW_READY\n');client.sendall(b'\x03');read_until(b'BYTE=3\r\n');prompt()
                if shutil.which('top'):
                    client.sendall(b'top\n');read_until(b'Tasks:');client.sendall(b'q');prompt()
                if shutil.which('vim'):
                    client.sendall(b'vim -Nu NONE -n\n');read_until(b'\x1b[?1049h');client.sendall(b'\x1b:q!\r');prompt()
                client.sendall(b'echo PTY_OK\n');read_until(b'\rPTY_OK\r\n');prompt()
                client.sendall(b'exit\n');p.wait(timeout=6);self.assertEqual(p.returncode,0)
            finally:
                client.close()
                if p.poll() is None:p.kill();p.wait()
                p.stderr.close()

    def test_disconnect_reaps_bash(self):
        with tempfile.TemporaryDirectory() as home:
            kwargs={}
            if os.geteuid()==0:
                user=pwd.getpwnam('nobody');os.chown(home,user.pw_uid,user.pw_gid)
                kwargs={'user':user.pw_uid,'group':user.pw_gid,'extra_groups':[]}
            client,server=socket.socketpair();client.settimeout(10)
            p=subprocess.Popen(['/usr/bin/python3',str(SCRIPT)],stdin=server,stdout=server,stderr=subprocess.PIPE,env={'STATE_DIRECTORY':home},**kwargs)
            server.close()
            try:
                data=b''
                while b'$ ' not in data:
                    chunk=client.recv(8192)
                    self.assertTrue(chunk);data+=chunk
                client.sendall(b'echo SHELL_PID=$$\n')
                data=b''
                while not (match:=re.search(rb'SHELL_PID=(\d+)\r\n',data)):
                    chunk=client.recv(8192)
                    self.assertTrue(chunk);data+=chunk
                child=int(match.group(1))
                client.close();p.wait(timeout=4)
                self.assertEqual(p.returncode,0)
                with self.assertRaises(ProcessLookupError): os.kill(child,0)
            finally:
                client.close()
                if p.poll() is None:p.kill();p.wait()
                p.stderr.close()
