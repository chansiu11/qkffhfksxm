// Static contract smoke check; does not launch WebGL or execute the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const html=readFileSync(new URL('../ai/preview.html',import.meta.url),'utf8');
const script=readFileSync(new URL('../ai/ai-preview.mjs',import.meta.url),'utf8');
test('preview DOM identifiers exist exactly once',()=>{
 for(const [,id] of script.matchAll(/querySelector\('#([\w-]+)'\)/g)){
  assert.equal([...html.matchAll(new RegExp('id="'+id+'"','g'))].length,1,id);
 }
});
test('preview static module imports exist',()=>{
 for(const [,path] of script.matchAll(/from ['"](\.\/[^'"]+)['"]/g))assert.ok(existsSync(new URL('../ai/'+path,import.meta.url)),path);
});
