# slopcheck

`slopcheck` asks two defensive questions: does the package or domain your AI assistant recommended exist, and how recently did it first appear?

Paste AI-generated code, install commands, dependency files, URLs, or chat answers into the browser UI, or run the Node CLI against a text file. `slopcheck` extracts npm packages, PyPI packages, and domains, then checks live public endpoints before you install or trust them.

## Why this exists

AI coding tools can hallucinate plausible names for libraries and websites. If a name does not exist yet, an attacker may be able to register it later and inherit the trust created by the AI answer.

Palo Alto Networks Unit 42 calls the domain version **phantom squatting**. Their 2026 research measured hallucinated domains across 913 brands, 685,339 adversarial prompts, and 2.1 million generated URLs, including roughly 250,000 unregistered hallucinated domains. Those are opportunities, not all confirmed attacks.

The related package attack is commonly called **slopsquatting**. A USENIX Security 2025 study by Spracklen et al. measured 576,000 code samples from 16 LLMs and found 19.7% of recommended packages were hallucinated.

This tool is defensive awareness only. It does not register names, enumerate targets for abuse, or test exploitability.

## What it checks

- npm package names against `https://registry.npmjs.org`
- PyPI package names against `https://pypi.org/pypi`
- Domain registration against the authoritative registry selected from IANA's RDAP bootstrap data
- Domain creation date from RDAP, with a visible warning for registrations under 30 days old
- npm and PyPI first-publish dates when the registries expose them
- URLs and bare domains in pasted text
- Common JavaScript and Python imports
- `npm`, `pnpm`, `yarn`, `bun`, `pip`, and `uv pip` install commands
- `package.json` dependency-style lines and `requirements.txt` style lines

Results deliberately do **not** use green or call anything safe. `PUBLISHED` and `REGISTERED` mean only that the name exists. `NEWLY REGISTERED` means the RDAP creation date is under 30 days old. `NOT FOUND` means the registry or authoritative RDAP service could not find the name. Age and existence are risk signals, not proof that a package or site is benign or malicious.

## Use the browser UI

Open `index.html` in a browser:

```sh
open index.html
```

Paste text, click **Check Names**, and review anything marked phantom before you trust it.

## Use the CLI

The CLI needs Node.js 18 or newer. There is no install step and no npm dependency.

```sh
node slopcheck.js file.txt
cat answer.txt | node slopcheck.js
node slopcheck.js --example
```

Example output:

```text
slopcheck: 8 found (5 packages, 3 domains)
5 registered/published  3 not found  0 unknown
```

Live checks need internet access. Network failures or non-200/non-404 registry responses are reported as `UNKNOWN`.

## Limits

Package-name extraction is intentionally conservative and can still produce false positives. Python import names often differ from PyPI distribution names. RDAP creation dates can be absent, and an old registration can still be malicious. Use `slopcheck` as a fast tripwire, then verify reputation, ownership, code, and important findings manually.

## Sources

- Unit 42, Phantom Squatting: https://unit42.paloaltonetworks.com/phantom-squatting-hallucinated-web-domains/
- Slopsquatting package research: USENIX Security 2025, Spracklen et al.
- Mend summary of the slopsquatting study: https://www.mend.io/blog/the-hallucinated-package-attack-slopsquatting/

## License

MIT. See `LICENSE`.
