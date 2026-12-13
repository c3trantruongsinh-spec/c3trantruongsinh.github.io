// Usage: node merge-resource-library-rules.mjs existing.json > merged.json
// Supply an export of the CURRENT deployed rules, not the legacy repository sample.
import {readFileSync} from 'node:fs';
const input = process.argv[2];
if (!input) throw new Error('Thiếu tệp rules JSON hiện hành.');
const live = JSON.parse(readFileSync(input,'utf8'));
const patch = JSON.parse(readFileSync(new URL('./resource-library.rules.json',import.meta.url),'utf8')).rules;
if (!live.rules || typeof live.rules !== 'object' || Array.isArray(live.rules)) throw new Error('Tệp không có đối tượng rules hợp lệ.');
for (const key of ['.read','.write','.validate']) {
  if (key in live.rules && ![false,'false'].includes(live.rules[key])) throw new Error('Rules cấp gốc cần được người quản trị rà soát trước.');
}
for (const name of Object.keys(live.rules)) if (name.startsWith('$')) throw new Error('Rules ký tự đại diện cấp gốc cần được người quản trị rà soát.');
for (const [name,rule] of Object.entries(patch)) {
  if (Object.hasOwn(live.rules,name)) throw new Error('Nhánh '+name+' đã tồn tại; đối chiếu thủ công, không ghi đè.');
  live.rules[name] = rule;
}
console.log(JSON.stringify(live,null,2));
