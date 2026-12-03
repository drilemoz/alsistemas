import test from 'node:test'
import assert from 'node:assert/strict'
import {visibleCollection,mongoCollections,inspectMongo,mongoFilter} from '../src/vault/mongo-browser.js'
import {createVault} from '../src/vault/index.js'
import {createServer} from '../src/server.js'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
const qp=(o)=>new URLSearchParams(o)
function cursor(items){return {sort(){return this},skip(){return this},limit(){return this},async close(){},async *[Symbol.asyncIterator](){yield*items}}}
test('explorador restringe coleções do cofre, operadores e tamanho de documentos',async()=>{
 const seen=[];const db={listCollections(query){return {async toArray(){return (query.name?[{name:query.name}]:[{name:'clientes'},{name:'api_credentials'},{name:'system.users'},{name:'private_tokens'}])}}},collection(name){seen.push(name);return {find(filter){assert.deepEqual(filter,{nome:{$eq:'Ana'}});return cursor([{nome:'Ana'},{big:'x'.repeat(34000)}])},listIndexes(){return cursor([{name:'_id_',key:{_id:1},unique:true}])}}},async command(){return {count:2,size:20,nindexes:1,secret:'not exposed'}}}
 assert.deepEqual(await mongoCollections(db),{database:'alsistemas',collections:['clientes']});for(const n of ['api_credentials','API_USAGE','system.users','private_tokens','x.$cmd','vault']){assert.equal(visibleCollection(n),false);await assert.rejects(inspectMongo(db,qp({collection:n,operation:'documents'})),e=>e.status===403)}
 assert.throws(()=>mongoFilter(qp({field:'$where',value:'"x"'})));assert.throws(()=>mongoFilter(qp({field:'nome',value:'{"$ne":null}'})));assert.throws(()=>mongoFilter(qp({field:'__proto__',value:'1'})))
 const doc=await inspectMongo(db,qp({collection:'clientes',operation:'documents',field:'nome',value:'"Ana"'}));assert.equal(doc.result[0].nome,'Ana');assert.equal(doc.truncated,true);assert.ok(!JSON.stringify(doc).includes('x'.repeat(1000)))
 assert.equal((await inspectMongo(db,qp({collection:'clientes',operation:'indexes'}))).result[0].name,'_id_');assert.equal((await inspectMongo(db,qp({collection:'clientes',operation:'stats'}))).result.documents,2);assert.deepEqual(seen,['clientes','clientes'])
})
