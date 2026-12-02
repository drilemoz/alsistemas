import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const admin=fileURLToPath(new URL('../admin/',import.meta.url))

test('npm real: configurações separadas permitem lockfile, ci e scripts sem rede',()=>{
  const files=['node_deploy_cli.py','node_dependencies.py','node_build.py','node_process.py']
  let flags
  for(const name of files){
    const content=fs.readFileSync(path.join(admin,name),'utf8')
    const matches=[...content.matchAll(/--userconfig=([^\s'"]+) --globalconfig=([^\s'"]+)/g)]
    assert.ok(matches.length,name)
    for(const m of matches){assert.notEqual(m[1],m[2],name); const pair=[`--userconfig=${m[1]}`,`--globalconfig=${m[2]}`];if(flags)assert.deepEqual(pair,flags);else flags=pair}
  }
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'als-npm-214-'))
  try{
    fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name:'als-fixture',version:'1.0.0',scripts:{start:'node -e "console.log(123)"'}}))
    const run=(...args)=>{
      const result=spawnSync('npm',[...flags,'--ignore-scripts','--offline','--no-audit','--no-fund',...args],{cwd:dir,env:{PATH:process.env.PATH,HOME:dir,LC_ALL:'C'},encoding:'utf8',timeout:20000})
      assert.equal(result.status,0,result.error?.message||result.stderr);return result.stdout
    }
    run('install','--package-lock-only','--lockfile-version=3')
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'package-lock.json'),'utf8')).lockfileVersion,3)
    run('ci'); run('run','build','--if-present'); assert.match(run('run','start'),/123/)
  } finally {fs.rmSync(dir,{recursive:true,force:true})}
})
