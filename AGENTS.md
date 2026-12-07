<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->
- Bracket byes are resolved by `resolveByes` (generate.ts): matches with ≤1 possible entrant get `bye: true`, auto-advance their lone team and are hidden in BracketView — keeps any bracket size finishable.
- Mount championship detail hooks only inside the loaded championship component; this keeps hook order stable while browser saves hydrate.
- Mark CS2 teams with their game and preserve their structured rosters in shared roster helpers; LoL identity matching must not replace CS2 players.
- Restore the last selected game after hydration, not in search validation; search validation must stay browser-storage-free for consistent SSR.
- Initialize the career ledger empty for SSR and load saved career data in the mount effect; identical first renders prevent ranking hydration errors.
- Keep CS2-only logo overrides in a separate exact-match resolver used by CS2 seeds and rendering; this protects the generated shared catalog and prevents LoL substring matches from winning.
- Keep LoL GOAT calculations in the browser-safe shared goats module, using structured roster starter helpers and the career ledger; this preserves game isolation and existing cloud-save coverage.
- Ranking tabs derive from validated URL search and update through navigation; this keeps direct links and browser history consistent.
- Apply global-market seller updates alongside buyer changes in match and split flows; this prevents transferred players from remaining on their previous team.
- Mark manually controlled rosters explicitly and retain them during hydration and save compression; intentional removals and starter changes must not be replaced by catalog rosters.
- Render player profiles through a shared portal-based drawer for inline and team rosters; this keeps career data and game isolation consistent.
- Share one transferred-player lock across each global market window, including both players in swaps; this prevents repeated moves through sibling leagues.
- Pass the game into venue-region normalization in match simulations; this keeps CS2 home advantage separate from LoL regions.
- Keep elite-event calculations in the browser-safe international module and mount the panel only for LoL Worlds/MSI; shared helpers and stable hook order preserve game isolation and cloud-save coverage.
- Scope elite arena tokens and CDN image backdrops to loaded LoL championship pages and live broadcast portals; explicit portal theming prevents domestic colors from leaking into elite broadcasts or CS2.
- Encode only simulator save keys through the shared browser storage adapter and queue cloud writes before local writes; compression reduces quota pressure without letting browser quota block cloud saves.
- Cloud status must reflect confirmed requests, retain failed/newer writes for retry, and flush before sign-out; a session alone is not proof that data was saved.
