import sys
import unittest
from pathlib import Path
from subprocess import CompletedProcess, TimeoutExpired
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'admin'))
from project_diagnostics import database_inventory
from helper import execute_task, TaskError

class DatabaseInventoryTests(unittest.TestCase):
    def test_fixed_sql_and_metrics(self):
        calls=[]
        def run(args,**kw):
            calls.append(args)
            self.assertEqual(args[:4],['/usr/bin/mariadb','--no-defaults','--protocol=socket','--user=root'])
            self.assertEqual(kw['timeout'],7)
            self.assertNotIn('shell',kw)
            sql=args[-1]
            if 'SCHEMATA' in sql: out='706F7274616C\t1\t1024\n'
            elif 'information_schema.TABLES' in sql: out='706F7274616C\t746162656C61\t496E6E6F4442\tNULL\t768\t256\n'
            elif 'GLOBAL STATUS' in sql: out='Threads_connected\t3\nSlow_queries\t0\n'
            else: out='max_connections\t100\nlong_query_time\t1.500000\n'
            return CompletedProcess(args,0,out,'')
        r=execute_task({'action':'database_inventory'},runner=run)
        self.assertEqual(len(calls),4)
        self.assertTrue(all(r['available'].values()))
        self.assertEqual(r['databases'],[{'name':'portal','tableCount':1,'bytes':1024}])
        self.assertEqual(r['tables'][0]['estimatedRows'],None)
        self.assertEqual(r['tables'][0]['engine'],'InnoDB')
        self.assertEqual(r['status']['threads_connected'],3)
        self.assertEqual(r['variables']['long_query_time'],1.5)
        self.assertTrue(all('SET SESSION max_statement_time=4;' in c[-1] for c in calls))
    def test_reject_custom_query(self):
        with self.assertRaises(TaskError): execute_task({'action':'database_inventory','sql':'DROP TABLE test'},runner=lambda *a,**k:self.fail('unexpected'))
    def test_partial_and_no_stderr(self):
        def run(args,**kw):
            if 'SCHEMATA' in args[-1]: return CompletedProcess(args,1,'','secret=abc')
            if 'GLOBAL STATUS' in args[-1]: raise TimeoutExpired(args,7)
            if 'GLOBAL VARIABLES' in args[-1]: return CompletedProcess(args,0,'password\tsecret\n','')
            return CompletedProcess(args,0,'','')
        r=database_inventory(run)
        self.assertEqual(r['available'],{'databases':False,'tables':True,'status':False,'variables':False})
        self.assertNotIn('secret',str(r))
    def test_limits_and_unicode(self):
        def run(args,**kw):
            if 'SCHEMATA' in args[-1]: out=''.join(f'{("bancoé"+str(i)).encode().hex()}\t0\t0\n' for i in range(101))
            elif 'information_schema.TABLES' in args[-1]: out=''.join(f'61\t{str(i).encode().hex()}\t\t0\tNULL\tNULL\n' for i in range(201))
            else: out=''
            return CompletedProcess(args,0,out,'')
        r=database_inventory(run)
        self.assertEqual(len(r['databases']),100);self.assertEqual(len(r['tables']),200)
        self.assertEqual(r['databases'][0]['name'],'bancoé0');self.assertTrue(all(r['truncated'].values()))
    def test_malformed_rows_not_partial_success(self):
        r=database_inventory(lambda args,**kw:CompletedProcess(args,0,'invalid\n',''))
        self.assertFalse(any(r['available'].values()))
