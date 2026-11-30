import { HtmlValidate } from 'html-validate';
import fs from 'node:fs';
const v = new HtmlValidate({ root: true, extends: ['html-validate:standard'], rules: { 'require-sri': 'off', 'void-style': 'off', 'doctype-style': 'off', 'no-trailing-whitespace': 'off', 'attribute-boolean-style': 'off' } });
for (const f of process.argv.slice(2)) {
  const r = await v.validateString(fs.readFileSync(f, 'utf8'));
  console.log(f, r.valid ? 'VALID' : 'INVALID', r.results.flatMap((x) => x.messages.map((m) => `${m.line}: ${m.ruleId}: ${m.message}`)).join(' | '));
}
