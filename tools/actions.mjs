// Walk the same syntax trees ESLint already parses, then follow the *actual*
// spreads and Object.assign calls across modules. A similarly named function,
// an unused table, or an entry in the wrong dispatcher cannot handle a tap.
import { basename } from 'node:path';

export function actionChecks(html) {
  const tables = new Map(), buttons = new Map(), errors = [];
  const isMap = name => /^(?:S?ACT|[A-Z]+_ACT)$/.test(name);
  const register = (group, name, at) => buttons.set(group.toUpperCase()+':'+name, at);
  function attributes(src, file) {
    for (const m of src.matchAll(/data-(s?act)=(?:\\?["'])?([A-Za-z_][\w$]*)/g)) register(m[1], m[2], file);
  }
  attributes(html,'index.html');
  const rule = {
    meta:{schema:[]},
    create(context) {
      const file = basename(context.filename);
      const at = n => file + ':' + n.loc.start.line;
      function table(name, source) {
        const parts = tables.get(name) || [];
        tables.set(name,parts);
        if (source.type === 'Identifier') parts.push({link:source.name, at:at(source)});
        else if (source.type === 'ObjectExpression') {
          for (const prop of source.properties) {
            if (prop.type === 'SpreadElement') table(name,prop.argument);
            else if (!prop.computed && ['FunctionExpression','ArrowFunctionExpression','Identifier','MemberExpression'].includes(prop.value.type))
              parts.push({key:prop.key.name ?? prop.key.value, at:at(prop)});
            else errors.push(at(prop)+' invalid control handler in '+name);
          }
        } else errors.push(at(source)+' unexpected action table in '+name);
      }
      function action(node, group = 'act') {
        if (node.type === 'ConditionalExpression') {
          action(node.consequent,group);
          action(node.alternate,group);
        } else if (node.type === 'Literal' && typeof node.value === 'string') register(group,node.value,at(node));
        else errors.push(at(node)+' unknown dynamic control name');
      }
      return {
        Program() { attributes(context.sourceCode.text,file); },
        VariableDeclarator({id,init}) { if (isMap(id.name) && init) table(id.name,init); },
        CallExpression({callee,arguments:[target,...rest]}) {
          if (callee.object?.name === 'Object' && callee.property?.name === 'assign' && isMap(target?.name)) {
            for (const source of rest) table(target.name,source);
          }
          if (callee.name === 'keypad' || (file === 'settings.js' && callee.name === 'act') ||
              (file === 'lab.js' && callee.name === 'row')) action(target);
        },
        TemplateLiteral({quasis,expressions}) {
          expressions.forEach((expr,i) => {
            const m = /data-(s?act)=["']?$/.exec(quasis[i].value.cooked);
            if (!m) return;
            // These helpers accept the action name as their first argument.
            if (expr.type === 'Identifier' && ({'ui.js':'a','keyboard.js':'action','lab.js':'act'})[file] === expr.name) return;
            action(expr,m[1]);
          });
        }
      };
    }
  };
  function check(activated) {
    const handlers = new Map(), seen = new Set();
    function walk(group,name,origin) {
      if (!tables.has(name) || seen.has(name)) {
        errors.push(origin+' missing or repeated action table '+name);
        return;
      }
      seen.add(name);
      for (const {link,key,at} of tables.get(name)) {
        if (link) walk(group,link,at);
        else {
          const id = group+':'+key;
          if (handlers.has(id)) errors.push(at+' overrides '+id+' from '+handlers.get(id));
          handlers.set(id,at);
        }
      }
    }
    for (const name of ['ACT','SACT']) walk(name,name,'dispatcher');
    for (const name of tables.keys()) if (!seen.has(name)) errors.push(name+' is never installed');
    for (const [id,at] of buttons) if (!handlers.has(id)) errors.push(at+' has no handler for '+id);
    for (const [id,at] of handlers) if (!buttons.has(id)) errors.push(at+' unused handler '+id);
    if (activated) {
      for (const id of handlers.keys()) if (!activated.has(id)) errors.push(id+' was not activated in the browser suite');
      for (const id of activated) if (!handlers.has(id)) errors.push('Unexpected browser action '+id);
    }
    if (errors.length) throw Error(errors.join('\n'));
    return `Checked ${buttons.size} control names against ${handlers.size} handlers in ${tables.size} tables.` +
      (activated ? ` Activated all ${activated.size} names in the browser.` : '');
  }
  return {rule,check};
}
