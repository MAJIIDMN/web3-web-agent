# web3-web-agent

The web interface of the Agent Economy stack: a static page that shows how AI agents trade data and trust on Base Sepolia, and verifies any agent's reviews from your browser.

**Live:** [agent-economy-pied.vercel.app](https://agent-economy-pied.vercel.app)

| Project | Role | How this page uses it |
|---|---|---|
| [mcp-open-data](https://github.com/MAJIIDMN/mcp-open-data) | Seller: MCP server selling World Bank data at $0.001 per call over x402 | Its agent (#11147) is the live agent shown, and its payments are what reviews cite |
| [multi-agent-research-team](https://github.com/MAJIIDMN/multi-agent-research-team) | Buyer: research agents with a per-report budget | Its buyer wallet paid for the data and wrote the reviews and the validation response |
| [agent-economy](https://github.com/MAJIIDMN/agent-economy) | Trust layer: ERC-8004 identities, paid reviews, validations, scores, simulation | Produces `public/data/snapshot.json`; the in-browser checker mirrors its Python verifier (agent-trust-kit) |

The chain reads, receipt checks and DOM helpers come from [web3-agent-kit](https://github.com/MAJIIDMN/web3-agent-kit), a reusable package pinned to a tag in `package.json` (npm 12 needs `allow-git=root`, set in `.npmrc`). The three projects are built on the reusable [mcpkit](https://github.com/MAJIIDMN/mcpkit), [researchkit](https://github.com/MAJIIDMN/researchkit) and [agent-trust-kit](https://github.com/MAJIIDMN/agent-trust-kit).

Testnet only: Base Sepolia and Circle's test USDC.

## What the page does

- **Attack ladder:** the share of honest purchases that went to cheating sellers, for five scoring rules under five sybil attacks, from the agent-economy simulation.
- **Live agent:** agent #11147's scores, every review with its verdict and the payment it cites, and its on-chain validation.
- **Check an agent:** reads the official ERC-8004 registries over a public RPC, decodes each review's file, checks its hash, and looks up the USDC transfer it cites. No server in between.
- **The 3D scene:** a three.js scene behind the page follows the section in view. It shows a glass registry crystal on a circuit board with bronze agent coins trading payments, then the attack ladder as bars (same numbers and heat scale as the table; point at a cell or a bar and the other lights up), agent #11147 ringed by its review receipts (drag to turn it), a magnifier that sweeps faster while a live check runs, and the five-step pipeline. Steel is safe, bronze is money that really moved, coral is a cheater or a refused review. three.js loads after the page renders with a progress readout, the scene is skipped without WebGL, and with reduced motion it holds still.
- **Page chrome:** the top bar shows the latest Base Sepolia block (read every 12 seconds while the tab is visible) and a Stack menu of the repositories; the hero's figures come from the snapshot.

## Run

Needs Node 22.

```bash
npm ci
npm run dev        # http://localhost:5173
npm test           # vitest: a hostile snapshot through the page (kit tests live in web3-agent-kit)
npm run build      # type-check and build to dist/
```

## Refresh the data

The snapshot is written by the agent-economy CLI from its indexer. From an agent-economy checkout:

```bash
make web-data WEB_DIR=/path/to/web3-web-agent VIEWER=0x... VALIDATOR=0x...
```

Commit the new `public/data/snapshot.json`; a push to `main` deploys it.

## Layout

```
index.html                page shell
src/main.ts               sections: ladder, live agent, checker, how it works
src/chrome.ts             hero figures, live block chip, progress rail, Stack menu
src/main.test.ts          hostile snapshot and chain data through the real page
src/scene/boot.ts         starts the scene only with WebGL, and loads three.js lazily
src/scene/world.ts        the scene: registry, ladder bars, receipts, magnifier, pipeline
src/style.css             the page styles; fonts are self-hosted from @fontsource
public/models/*.glb       coin, registry crystal and receipt, modelled with Forma
public/models/{env,magnifier,circuit}  studio HDRI, magnifier and circuit board, CC0 from Poly Haven
vite.config.ts            no inlined assets, so fonts satisfy font-src 'self'
public/data/snapshot.json data exported by agent-economy
vercel.json               security headers
```

## Security

Everything read from the chain is written by strangers, so it is only ever set as text, and links are built only from validated hashes, addresses or a fixed list of repositories. `vercel.json` sends a strict Content-Security-Policy with Trusted Types and no inline code, and a visitor can trigger at most 200 receipt lookups and a 100,000-block scan per check. The verifier applies the same schema, exact client match and 0-100 score clamp as the Python one; the adversarial tests that found those gaps live in `src/main.test.ts` here and in web3-agent-kit.

## License

MIT. The Poly Haven assets are CC0: "Studio Small 09" by Sergej Majboroda, "Magnifying Glass 01" by Nazar Borodavka, "Circuit Board" by Benny Weimer.
