// Compile lib/assessment-components.ts with tsc --outDir /tmp/dkps-stage62
// --target ES2020 --module commonjs --strict, then pass the emitted path here.
const assert = require('node:assert/strict');
const { components, summarizeComponents: summary, acceptsManualComponent: manual } = require(process.argv[2]);
const legacy = { ca: 'manual40', exam: 'manual60' };
const hybrid = { ca: 'cbtPractical20', exam: 'objTheory' };
assert.deepEqual(summary(hybrid,{cbt_ca:18,practical:16,obj:17,theory:32}),{ca:34,exam:49,total:83,missing:[],invalid:[],complete:true});
assert.equal(summary(hybrid,{cbt_ca:16,practical:20,obj:0,theory:0}).ca,36);
assert.equal(summary(legacy,{ca:0,exam:0}).total,0);
assert.equal(summary(legacy,{ca:0,exam:null}).total,null);
assert.equal(summary(hybrid,{cbt_ca:20,practical:21,obj:20,theory:40}).ca,null);
assert.equal(summary({ca:'twoTests20',exam:'cbt60'},{test1:20,test2:20,cbt_exam:60}).total,100);
assert.equal(summary({ca:'cbt40',exam:'manual60'},{cbt_ca:0,exam:60}).total,60);
assert.equal(manual(hybrid,'cbt_ca',18),false);
assert.equal(manual(hybrid,'obj',0),false);
assert.equal(manual(hybrid,'practical',20),true);
assert.equal(manual(hybrid,'theory',41),false);
assert.equal(manual(hybrid,'theory',NaN),false);
assert.equal(manual(hybrid,'ca',40),false);
for (let n=0;n<=100;n++) { const s=summary({combined:true},{combined:n}); assert.equal(s.total,n); assert.ok(s.ca>=0 && s.ca<=40 && s.exam>=0 && s.exam<=60); }
for (const ca of ['manual40','cbt40','twoTests20','cbtPractical20']) for(const exam of ['manual60','cbt60','objTheory']) { const f=components({ca,exam}); assert.equal(f.filter(x=>x.group==='ca').reduce((s,x)=>s+x.max,0),40); assert.equal(f.filter(x=>x.group==='exam').reduce((s,x)=>s+x.max,0),60); }
console.log('Stage 6.2A component model: all assertions passed.');
