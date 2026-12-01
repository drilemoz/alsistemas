#!/usr/bin/python3
"""Socket systemd -> PTY Bash, exclusivamente sob usuário separado sem sudo."""
import errno
import fcntl
import os
import pty
import select
import signal
import socket
import struct
import termios
import time

LIMIT = 65536

def decode_input(pending, data, resize):
    """Raw UTF-8 plus reserved 0xff + uint16 cols/rows control frame."""
    pending.extend(data)
    result = bytearray()
    while pending:
        marker = pending.find(b'\xff')
        if marker < 0:
            result.extend(pending); pending.clear(); break
        result.extend(pending[:marker]); del pending[:marker]
        if len(pending) < 5: break
        cols, rows = struct.unpack('!HH', pending[1:5]); del pending[:5]
        if 20 <= cols <= 160 and 10 <= rows <= 60: resize(cols, rows)
    return result


def reap_shell(pid):
    """Bounded cleanup of the direct child; systemd owns remaining descendants."""
    try:
        if os.waitpid(pid, os.WNOHANG)[0]: return
        try: os.kill(pid, signal.SIGHUP)
        except ProcessLookupError: pass
        deadline = time.monotonic() + 0.5
        while time.monotonic() < deadline:
            if os.waitpid(pid, os.WNOHANG)[0]: return
            time.sleep(0.025)
        try: os.kill(pid, signal.SIGKILL)
        except ProcessLookupError: pass
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass


def serve(conn):
    if os.geteuid() == 0:
        raise RuntimeError('Terminal não pode executar como root')
    pid, fd = pty.fork()
    if pid == 0:
        conn.close() if conn.fileno() > 2 else None
        home = os.environ.get('STATE_DIRECTORY', '/var/lib/alsistemas-terminal')
        os.chdir(home)
        os.execve('/bin/bash', ['bash', '--noprofile', '--norc', '-i'], {
            'HOME':home, 'PATH':'/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
            'TERM':'xterm-256color', 'LANG':'C.UTF-8', 'PS1':'\\[\\e[32m\\]vps:\\W\\[\\e[0m\\]\\$ ',
            'HISTFILE':'/dev/null', 'PAGER':'less', 'SYSTEMD_PAGER':'less', 'SYSTEMD_COLORS':'1',
        })
    try:
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 30, 100, 0, 0))
        conn.setblocking(False); os.set_blocking(fd, False)
        to_pty, to_client = bytearray(), bytearray()
        pending = bytearray()
        def resize(cols, rows):
            fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
        eof = False
        deadline = time.monotonic() + 1800
        while time.monotonic() < deadline:
            if eof and not to_client: break
            readers = [conn] if not eof and len(to_pty)<LIMIT else []
            if not eof and len(to_client)<LIMIT: readers.append(fd)
            writers = ([conn] if to_client else []) + ([fd] if to_pty and not eof else [])
            r,w,_ = select.select(readers,writers,[],1)
            if conn in r:
                try: data=conn.recv(4096)
                except BlockingIOError: data=None
                except ConnectionResetError: break
                if data == b'': break
                if data: to_pty.extend(decode_input(pending, data, resize))
            if fd in r:
                try: data=os.read(fd,8192)
                except OSError as exc:
                    if exc.errno in (errno.EAGAIN, errno.EWOULDBLOCK): data=None
                    elif exc.errno==errno.EIO: data=b''
                    else: raise
                if data == b'': eof=True
                elif data: to_client.extend(data)
            if conn in w:
                try: del to_client[:conn.send(to_client)]
                except BlockingIOError: pass
                except (BrokenPipeError, ConnectionResetError): break
            if fd in w and not eof:
                try: del to_pty[:os.write(fd,to_pty)]
                except OSError as exc:
                    if exc.errno==errno.EIO: eof=True
                    elif exc.errno not in (errno.EAGAIN, errno.EWOULDBLOCK): raise
    finally:
        os.close(fd)
        reap_shell(pid)

if __name__=='__main__':
    # Duplica o socket para não fechar stdin/stdout do filho após pty.fork().
    with socket.socket(fileno=os.dup(0)) as connection:
        serve(connection)
