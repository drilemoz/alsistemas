import hashlib
import json
import os
import stat
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
import managed_hosting as host
import helper

class HostingInspection(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name); self.project=self.root/'portal'; self.uid=os.getuid()
        helper.create_project({'action':'create_project','name':'portal','type':'static','displayName':'Portal'},self.root)
        self.upload=self.root/('upload-'+'a'*24+'.zip')
    def task(self, files):
        with zipfile.ZipFile(self.upload,'w',zipfile.ZIP_DEFLATED) as z:
            for name,data in files: z.writestr(name,data)
        return {'action':'inspect_project_zip','name':'portal','upload':self.upload.name,'sha256':hashlib.sha256(self.upload.read_bytes()).hexdigest()}
    def inspect(self,task):
        return host.deploy(task,self.project,self.root,self.uid,self.uid,inspect_only=True)
    def test_next_wrapped_and_no_mutation(self):
        old=(self.project/'public/index.html').read_bytes()
        package=json.dumps({'dependencies':{'next':'16.4.6'},'engines':{'node':'22.x'},'scripts':{'build':'next build','start':'next start'}})
        task=self.task([('Portal/package.json',package),('Portal/.env.example','EXAMPLE=not-returned'),('Portal/.github/workflows/test.yml','x')])
        result=self.inspect(task)
        self.assertEqual(result['technology'],'nextjs'); self.assertEqual(result['node'],'22.x'); self.assertTrue(result['wrapped']); self.assertFalse(result['publishable']); self.assertEqual(result['lockfiles'],[])
        self.assertEqual(result['scripts'],{'build':True,'start':True}); self.assertNotIn('not-returned',str(result)); self.assertTrue(any('lockfile' in x for x in result['warnings']))
        with self.assertRaisesRegex(host.HostingError,'Next.js detectado'):
            host.deploy({**task,'action':'publish_project_zip'},self.project,self.root,self.uid,self.uid)
        self.assertEqual(old,(self.project/'public/index.html').read_bytes())
        self.assertFalse((self.project/'.als-release.json').exists())
        self.assertFalse(list(self.project.glob('.als-stage-*')))
    def test_dockerignore_does_not_block_portal_preparation(self):
        package=json.dumps({'dependencies':{'next':'16.4.6'},'engines':{'node':'22.x'},'scripts':{'build':'next build','start':'next start'}})
        task=self.task([('Portal/package.json',package),('Portal/.dockerignore','.env\nnode_modules'),('Portal/.env.example','EXAMPLE='),('Portal/app/[slug]/page.tsx','source')])
        profile=self.inspect(task)
        self.assertEqual(profile['preflight']['blockedFiles'],0)
        self.assertIn('.dockerignore',profile['preflight']['ignoredNames'])
        with zipfile.ZipFile(self.upload) as z, tempfile.TemporaryDirectory(dir=self.root) as work:
            plan=host.node_candidate(z,self.project,Path(work),self.uid,task['sha256'])
            self.assertFalse((self.project/host.NODE_CANDIDATE/'source/.dockerignore').exists())
            self.assertTrue((self.project/host.NODE_CANDIDATE/'source/app/[slug]/page.tsx').exists())
        self.assertEqual(plan['state'],'blocked')
        self.assertEqual(len(plan['blockers']),1)
        self.assertIn('package-lock.json',plan['blockers'][0])
        self.assertEqual(host.source_entry_policy(('.env',)),'blocked')
        self.assertEqual(host.source_entry_policy(('.npmrc',)),'blocked')

    def test_static_and_php_compatibility(self):
        result=self.inspect(self.task([('public/index.html','ok'),('public/style.css','body {}')]))
        self.assertTrue(result['publishable']); self.assertEqual(result['files'],2)
        result=self.inspect(self.task([('index.html','ok'),('.env','secret')]))
        self.assertFalse(result['publishable'])
        result=self.inspect(self.task([('index.php','<?php echo 1;')]))
        self.assertFalse(result['publishable'])
        with zipfile.ZipFile(self.upload) as z:
            self.assertTrue(host.inspect_archive(z,'php')['publishable'])
    def test_node_and_vite(self):
        for dep,tech in [('express','nodejs'),('vite','vite')]:
            with self.subTest(dep=dep):
                result=self.inspect(self.task([('package.json',json.dumps({'devDependencies':{dep:'1'}})),('package-lock.json','{}')]))
                self.assertEqual(result['technology'],tech); self.assertEqual(result['lockfiles'],['package-lock.json']); self.assertFalse(result['publishable'])
    def test_rejects_unsafe_archives(self):
        link=zipfile.ZipInfo('link'); link.create_system=3; link.external_attr=(stat.S_IFLNK|0o777)<<16
        for bad in [[('../x','x')],[(link,'/etc/passwd')],[('A','x'),('a','y')],[('x','x'),('x/y','y')]]:
            with self.subTest(bad=bad), self.assertRaises(host.HostingError): self.inspect(self.task([('package.json','{}'),*bad]))
        with self.assertRaises(host.HostingError): self.inspect(self.task([('package.json','x'*65537)]))
        with self.assertRaises(host.HostingError): self.inspect(self.task([('package.json','[]')]))
        with self.assertRaises(host.HostingError): self.inspect({**self.task([('index.html','x')]),'sha256':'0'*64})
