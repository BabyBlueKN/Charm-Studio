// Runs only as a child of assistant.spec.ts. No network, files or real login.
if (process.argv.slice(2).join(' ') === 'login status') {
  console.error('Logged in using ChatGPT');
} else {
  if (!process.argv.includes('read-only') || !process.argv.includes('--ephemeral')) process.exit(2);
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  const { context, request, history } = JSON.parse(text.trim().split('\n').at(-1));
  if (request === 'Change the detail to 2 mm' && context.parts[0].dimensions.kind === 'stamp') {
    console.log(JSON.stringify({ reply: 'Check the new height.', tool: 'set_dimensions', args: { changes: [{ field: 'detailMm', value: 2 }] } }));
  } else {
    console.log(JSON.stringify({ reply: context.workspace + ' / ' + context.view + ' / ' + history.length }));
  }
}
