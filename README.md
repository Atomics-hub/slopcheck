# slopcheck

`slopcheck` asks one defensive question: does the package or domain your AI assistant just recommended actually exist?

Paste AI-generated code, install commands, dependency files, URLs, or chat answers into the browser UI, or run the Node CLI against a text file. `slopcheck` extracts npm packages, PyPI packages, and domains, then checks live public endpoints before you install or trust them.

## Why this exists

AI coding tools can hallucinate plausible names for libraries and websites. If a name does not exist yet, an attacker may be able to register it later and inherit the trust created by the AI answer.

Palo Alto Networks Unit 42 calls the domain version **phantom squatting**. Their 2026 research measured hallucinated domains across 913 brands, 685,339 adversarial prompts, and 2.1 million generated URLs, including roughly 250,000 unregistered hallucinated domains. Those are opportunities, not all confirmed attacks.

The related package attack is commonly called **slopsquatting**. A USENIX Security 2025 study by Spracklen et al. measured 576,000 code samples from 16 LLMs and found 19.7% of recommended packages were hallucinated.

This tool is defensive awareness only. It does not register names, enumerate targets for abuse, or test exploitability.

## What it checks

- npm package names against `https://registry.npmjs.org`
- PyPI package names against `https://pypi.org/pypi`
- Domains with Google DNS-over-HTTPS A-record lookups
- URLs and bare domains in pasted text
- Common JavaScript and Python imports
- `npm`, `pnpm`, `yarn`, `bun`, `pip`, and `uv pip` install commands
- `package.json` dependency-style lines and `requirements.txt` style lines

Green means the registry or DNS lookup found it. Red means it does not currently exist at that endpoint. Treat red results as "verify before installing or clicking," not as proof of malice.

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
5 real  3 phantom  0 unknown
```

Live checks need internet access. Network failures or non-200/non-404 registry responses are reported as `UNKNOWN`.

## Limits

Package-name extraction is intentionally conservative and can still produce false positives. Python import names often differ from PyPI distribution names, and DNS A-record checks are not the same as a full domain-registration check. Use `slopcheck` as a fast tripwire, then verify important findings manually.

## Sources

- Unit 42, Phantom Squatting: https://unit42.paloaltonetworks.com/phantom-squatting-hallucinated-web-domains/
- Slopsquatting package research: USENIX Security 2025, Spracklen et al.
- Mend summary of the slopsquatting study: https://www.mend.io/blog/the-hallucinated-package-attack-slopsquatting/

## License

MIT. See `LICENSE`.
