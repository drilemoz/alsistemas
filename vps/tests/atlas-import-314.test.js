import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
const css=fs.readFileSync(new URL('../public/style.css',import.meta.url),'utf8')
test('import remains available without manual driver installer, modal is separate from connection form',()=>{
 assert.match(html,/<div class="vault-driver-actions">[^]*?id="vault-import-open"[^]*?id="vault-driver-state"[^]*?<\/div>/);assert.doesNotMatch(html,/id="vault-driver-install"/)
 assert.match(css,/\.vault-driver-actions\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
 const form=html.slice(html.indexOf('<form id="vault-config"'),html.indexOf('</form>',html.indexOf('<form id="vault-config"')))
 assert.ok(!form.includes('vault-import-text'))
 const modal=html.slice(html.indexOf('<dialog id="vault-import-dialog"'),html.indexOf('</dialog>',html.indexOf('<dialog id="vault-import-dialog"')))
 assert.match(modal,/id="vault-import-text"/);assert.match(modal,/id="vault-import-apply"/)
})
test('clipboard and file only stage text; explicit Preencher applies; close clears secrets',()=>{
 const paste=app.slice(app.indexOf("$('vault-import-paste').addEventListener"),app.indexOf("$('vault-import-file-button').addEventListener"))
 assert.match(paste,/\$\('vault-import-text'\).value=text/);assert.doesNotMatch(paste,/await vaultImport\(/)
 assert.match(app,/vaultImportDialog.addEventListener\('close',vaultImportClear\)/)
 assert.match(app,/\$\('vault-import-apply'\).addEventListener\('click',\(\)=>vaultImport/)
 assert.match(app,/generation!==vaultImportGeneration/)
})
