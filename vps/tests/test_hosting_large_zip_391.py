import hashlib
import os
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'admin'))
import helper
import managed_hosting as host

class LargeHostingZip(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.site = self.root / 'memorias'
        self.uid = os.getuid()
        self.upload = self.root / ('upload-' + 'a' * 24 + '.zip')
        helper.create_project({'action':'create_project','name':'memorias','type':'static','displayName':'Memórias'}, self.root)

    def task(self):
        with self.upload.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').hexdigest()
        return {'action':'publish_project_zip','name':'memorias','upload':self.upload.name,'sha256':digest}

    def deploy(self, inspect=False):
        return host.deploy(self.task(),self.site,self.root,self.uid,self.uid,inspect_only=inspect)

    def test_70_mib_zip_and_more_than_96_mib_extracted(self):
        block = b'X' * (1024*1024)
        with zipfile.ZipFile(self.upload,'w') as z:
            z.writestr('public/index.html','<h1>Memórias</h1>')
            with z.open('public/assets/photo.bin','w') as stream:
                for _ in range(70): stream.write(block)
            entry = zipfile.ZipInfo('public/assets/catalog.txt')
            entry.compress_type = zipfile.ZIP_DEFLATED
            with z.open(entry,'w') as stream:
                for _ in range(35): stream.write(block)
        self.assertGreater(self.upload.stat().st_size,70*1024*1024)
        self.assertLess(self.upload.stat().st_size,71*1024*1024)
        old = (self.site/'public/index.html').read_bytes()
        inspected = self.deploy(inspect=True)
        self.assertTrue(inspected['publishable'] and inspected['zipVerified'])
        self.assertEqual(inspected['files'],3)
        self.assertGreater(inspected['expandedBytes'],105*1024*1024)
        self.assertEqual((self.site/'public/index.html').read_bytes(),old)
        result = self.deploy()
        self.assertTrue(result['extracted'] and result['zipVerified'])
        self.assertEqual(result['expandedBytes'],inspected['expandedBytes'])
        self.assertEqual((self.site/'public/assets/photo.bin').stat().st_size,70*1024*1024)
        self.assertEqual((self.site/'public/assets/catalog.txt').stat().st_size,35*1024*1024)
        with (self.site/'public/assets/photo.bin').open('rb') as stream:
            actual = hashlib.file_digest(stream,'sha256').hexdigest()
        expected = hashlib.sha256()
        for _ in range(70): expected.update(block)
        self.assertEqual(actual,expected.hexdigest())
        self.assertEqual((self.site/'.als-release-previous/index.html').read_bytes(),old)
        self.assertFalse(list(self.site.glob('.als-stage-*')))

    def test_corrupted_payload_and_oversize_preserve_public(self):
        old = (self.site/'public/index.html').read_bytes()
        with zipfile.ZipFile(self.upload,'w') as z:
            z.writestr('index.html',b'UNIQUE_PAYLOAD')
        data = self.upload.read_bytes().replace(b'UNIQUE_PAYLOAD',b'BROKEN_PAYLOAD')
        self.upload.write_bytes(data)
        for inspect in (True,False):
            with self.assertRaises(host.HostingError): self.deploy(inspect)
        with self.upload.open('wb') as f: f.truncate(host.MAX_ZIP+1)
        with self.assertRaisesRegex(host.HostingError,'128 MiB'): self.deploy()
        self.assertEqual((self.site/'public/index.html').read_bytes(),old)
        self.assertFalse(list(self.site.glob('.als-stage-*')))
