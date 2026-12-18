const test=require('node:test');
const assert=require('node:assert/strict');
const {context,rank,feedback,insertion,valid}=require('../app/logic.js');
const atEnd=s=>context(s,s.length,s.length);
const fresh=()=>({suggest:true,learning:true,memory:[],custom:[]});

test('does not edit a selection, mid-word, URL, number, or email',()=>{
  assert.equal(context('letter',2,2),null);
  assert.equal(context('letter',2,5),null);
  for(const token of ['https://test','someone@server','code7']) assert.equal(atEnd(token),null);
});
test('separates the partial word and respects sentence boundaries',()=>{
  assert.equal(atEnd('First part. One more thi').key,'one more');
  assert.equal(atEnd('One more thi').part,'thi');
  assert.equal(atEnd("Let’s write ").key,"let's write");
  assert.equal(atEnd("start\n").key,'');
});
test('completion replaces just the prefix and keeps punctuation',()=>{
  assert.deepEqual(insertion('a le, now',context('a le, now',4,4),'letter'),{from:2,to:4,text:'letter'});
  assert.deepEqual(insertion('next ',atEnd('next '),'week'),{from:5,to:5,text:'week '});
});
test('manual terms retain casing, duplicates are removed',()=>{
  let s=fresh();s.custom.push('Quillstep','Quill');
  assert.deepEqual(rank(atEnd('A qui'),s,['quill','quiet'],['quillstep']),['Quillstep','Quill','quiet']);
  assert.equal(rank(atEnd('A QUI'),s,[],[])[0],'QUILLSTEP');
  assert.equal(valid.test('two words'),false);
  assert.equal(valid.test('Düsseldorf'),true);
});
test('off means neither use nor update learned data',()=>{
  let s=fresh();feedback(s,'hello','Glen',1.2);
  assert.equal(rank(atEnd('hello '),s,['there'],[])[0],'Glen');
  s.learning=false;
  const before=JSON.stringify(s.memory);
  feedback(s,'hello','World',1.2);
  assert.deepEqual(rank(atEnd('hello '),s,['there'],[]),['there']);
  assert.equal(JSON.stringify(s.memory),before);
  s.suggest=false;
  assert.deepEqual(rank(atEnd('hello '),s,['there'],[]),[]);
});
test('repeated typed feedback fires, negative feedback weakens pairs',()=>{
  const s=fresh();
  const pick=()=>rank(atEnd('good '),s,['morning'],[])[0];
  feedback(s,'good','evening',.62);assert.equal(pick(),'morning');
  feedback(s,'good','evening',.62);assert.equal(pick(),'evening');
  for(let i=0;i<8;i++) feedback(s,'good','evening',-.3);
  assert.equal(pick(),'morning');
});
test('memory is bounded and three unique suggestions are offered',()=>{
  const s=fresh();
  for(let i=0;i<1510;i++) feedback(s,String(i),'example',1.2);
  assert.equal(s.memory.length,1500);
  assert.deepEqual(rank(atEnd('my '),s,['one','one','two','three','four'],[]),['one','two','three']);
});
