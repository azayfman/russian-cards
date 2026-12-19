// Development only. The app and its offline copy ship without npm modules.
// Check event handlers inside closures too, even if a browser cannot expose
// their feature (for example, microphone input on some WebKit builds).
import { actionChecks } from './actions.mjs';
import { readFileSync } from 'node:fs';
import { ESLint } from 'eslint';
import globals from 'globals';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../',import.meta.url));
const actions = actionChecks(readFileSync(new URL('../index.html',import.meta.url),'utf8'));
const lint = new ESLint({
  cwd:root, overrideConfigFile:true,
  overrideConfig:[
    {
      files:['js/**/*.js','sw.js'],
      languageOptions:{ecmaVersion:'latest',sourceType:'module',globals:globals.browser},
      plugins:{course:{rules:{actions:actions.rule}}},
      rules:{
        'course/actions':'error',
        'no-undef':'error',
        'no-redeclare':'error',
        'no-const-assign':'error',
        'no-import-assign':'error',
        'no-dupe-keys':'error',
        'no-unreachable':'error',
        'valid-typeof':'error',
        'no-unsafe-optional-chaining':'error',
        'no-unexpected-multiline':'error',
        'no-unsafe-finally':'error',
        'no-self-assign':'error',
        'no-dupe-else-if':'error'
      }
    },
    { files:['sw.js'],languageOptions:{sourceType:'script',globals:globals.serviceworker} }
  ]
});
const result=await lint.lintFiles(['js/**/*.js','sw.js']);
const problems=result.reduce((n,r)=>n+r.errorCount,0);
if (problems) {
  console.error((await lint.loadFormatter('stylish')).format(result));
  process.exitCode=1;
} else {
  console.log(actions.check());
  console.log('Checked bindings and control flow in '+result.length+' JavaScript files.');
}
