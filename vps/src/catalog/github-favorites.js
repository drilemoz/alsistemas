import { readJson, writeJson } from '../store.js'
import { validateRepo } from '../updates.js'
const FILE='github-favorites.json'
const MAX=200
const invalid=(message,status=400)=>Object.assign(new Error(message),{status})
export function listGithubFavorites(){
  const value=readJson(FILE)
  if(value===null)return []
  if(!Array.isArray(value)||value.length>MAX||value.some(x=>!validateRepo(x)||x!==x.toLowerCase())||new Set(value).size!==value.length)throw invalid('Arquivo de favoritos inválido.',503)
  return value
}
export function saveGithubFavorite(input){
  if(!input||Object.keys(input).sort().join(',')!=='favorite,repo'||!validateRepo(input.repo)||typeof input.favorite!=='boolean')throw invalid('Favorito inválido.')
  const repo=input.repo.toLowerCase(), all=new Set(listGithubFavorites())
  if(input.favorite){if(!all.has(repo)&&all.size>=MAX)throw invalid('Limite de 200 favoritos atingido.',409);all.add(repo)}else all.delete(repo)
  const favorites=[...all];writeJson(FILE,favorites);return {favorites}
}
