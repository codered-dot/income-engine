An agent can complete a task on your site when it can find the task, fill in a real form, submit it to an endpoint that answers, and read the result. Reading a page and using a page are different jobs, and most sites pass the first and fail the second. You can test the outside-in part in five minutes with one form, one fetch and no special tool.

## Reading is not doing

A crawler that lifts text from a page has finished its job when the text is in the HTML. An agent that wants to book a demo, send a question or start a trial has to keep going: find the control, put values into it, send the request and interpret the reply.

That chain breaks in ordinary places. A form with no `action` needs JavaScript to submit. A form with inputs that have no `<label for>` gives an agent nothing to attach a value to. A submit button that is a `div` with a click handler does not exist for a parser. A captcha with no alternative ends the task at the last step.

## The five parts of a task

An agent needs all five, in this order:

1. **A named task.** A heading or link that says what the page is for: contact, pricing, documentation, sign-up.
2. **A form with labels and a real action.** `action` and `method` on the `<form>`, and a `<label for>` or `aria-label` for each input.
3. **An endpoint that answers.** The action URL accepts the request and returns a page or a JSON body the agent can read, not a `404` or a challenge.
4. **A next step.** A confirmation, a reference number or a clear error message. Silence is a failed task even when the request reached the server.
5. **No challenge without a fallback.** A captcha or bot check is allowed, but it needs a documented alternative for clients that cannot solve it.

If one of the five is missing, the agent stops there. The score on a readability test does not tell you which one.

## Test one task in five minutes

Pick the task a customer would do, not the home page in general. Then run these steps:

1. **Find the task with no search box.** Open the home page with JavaScript off and look for a link named contact, pricing, docs or sign-up. If you cannot find it, an agent will not either.
2. **Read the form element.** View the source and find `<form>`. Write down its `action` and `method`. No `action` means the submit is scripted.
3. **Check the labels.** Every input needs a `<label for="id">` or an `aria-label`. A placeholder is not a label: it disappears when the field has a value.
4. **Check the endpoint.** Send one request to the action URL and read the status. A `404` or `405` is a hard stop; a `400` with a readable message is often a working endpoint.
5. **Look for a challenge.** Search the page for `captcha`, `turnstile`, `hcaptcha` or `recaptcha`. If you find one, look for a fallback address or a documented API path.
6. **Submit once by hand.** Send a real test message to yourself and read what comes back. The reply is the part an agent has to interpret.

Those six steps take less time than reading this section twice. Record the answers; a second run next month then compares like with like.

## The December 2026 numbers and what they do not prove

Our December 2026 index scored 167 home pages out of 300 listed domains. The median score was 49 out of 100, and 131 of the 167 scored pages received grade F.

None of those 11 checks submits a form. The index reads the page: crawler access, extractability, structured data, semantic HTML and similar signals. It can tell you that a page is hard to parse; it cannot tell you that the contact form works. That is why a page can score in the middle of the index and still fail the one task a customer came for.

The measured numbers describe one fixed snapshot of home pages. They are not a statement about forms, and they are not a forecast for your site. Use them as a reason to test the task yourself, not as a result about tasks.

## What the machine check cannot do

The task checker reads the home page and scores what it can see there. It cannot do the following, and no outside-in check can:

- Submit a real form with real data.
- Pass a login, a paywall or a captcha.
- Judge whether the confirmation message is useful.
- Follow a task that starts on a page the checker does not read.
- Prove that the business logic behind the endpoint is correct.

So the checker finds the structural blockers, and a human confirms the task. That split is the honest one: a green result means "nothing obvious stops an agent", not "the task works".

## How to do it with the AI agent task checker

The [AI agent task checker](https://freetools.codered-engine.workers.dev/tools/ai-agent-task-checker) reads the home page for the parts of a task. Paste a domain and read the result in this order:

1. **Forms, labels and the action URL.** A form without an action, or an input without a label, is the first thing to fix.
2. **Captcha or bot challenge scripts.** A challenge with no fallback ends the task for a machine client.
3. **Named action links.** Contact, pricing, docs and sign-up should be plain links, not only menu items drawn by a script.
4. **potentialAction and SearchAction.** Markup that names an action should point at an endpoint the site actually runs.
5. **llms.txt and a JSON entry point.** These help a client find the right page; they do not replace a working form.

After the fix, run the same task by hand with JavaScript off. If the form still needs a browser to submit, an agent that does not run a browser still cannot finish.

The [December 2026 report](https://blog.codered-engine.workers.dev/state-of-ai-readiness-december-2026) prints the snapshot figures above with their date and states which checks the index runs. For the access side, read [can ChatGPT read your website](/can-chatgpt-read-your-website/). For the markup an agent uses to understand the site, read [why your sitemap and schema mean nothing to an agent](/sitemap-schema-ai-agents/). The [competitor compare](https://freetools.codered-engine.workers.dev/tools/competitor-ai-compare) runs five free checks on two domains when you want to see where a rival is ahead.

## FAQ

### Can an AI agent fill in any contact form?

Only if the form has labelled inputs, a real `action` and a submit that works without a script, and only if no challenge blocks the request. Many contact forms are three script tags and a `div` button, which a parser cannot operate.

### Does a captcha make my site unusable for agents?

It makes the form unusable for an agent that cannot solve it. Keep the captcha if you need it, but add a fallback: a plain email address, a documented API endpoint or a form variant that accepts a known client. Without a fallback, the task ends at the challenge.

### Is a JSON API better than a form for agent tasks?

For a machine client, yes: a documented endpoint with a readable error body is easier to use than a form built for a browser. A form is still the right choice for people. The practical answer is often both, with the form and the endpoint sharing the same validation.

### Can a page score well and still fail a task?

Yes. The index and the task checker read signals on a page; neither submits a form. A page can pass every readability check and still have a submit button that only works in a browser.
