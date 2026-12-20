// claude giả lập tối giản: in lại argv, cwd và vài biến môi trường dưới dạng một dòng stream-json "result".
const keys = Object.keys(process.env).filter((k) => /^(CLAUDE|ANTHROPIC|COMPANY_|GITHUB_TOKEN|AWS_|NPM_TOKEN)/i.test(k)).sort();
const result = JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: keys });
process.stdout.write(`${JSON.stringify({ type: 'system', subtype: 'init', session_id: 'fake-session' })}\n`);
process.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result, session_id: 'fake-session' })}\n`);
