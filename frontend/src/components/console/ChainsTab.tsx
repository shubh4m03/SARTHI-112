import { SectionLabel } from '@/components/bulletin'
import { Button } from '@/components/ui/button'
import type { OfficialView } from '@/lib/api'
import { ChainCard } from './ChainCard'

/** Alert-chains tab: desk controls (ledger + reset) beside the list of chain slips. */
export function ChainsTab({
  chains,
  token,
  onDone,
  onReset,
}: {
  chains: OfficialView[] | null
  token: string
  onDone: (msg: string) => void
  onReset: () => void
}) {
  return (
    <div className="grid gap-8 desk:grid-cols-12 desk:items-start desk:gap-x-8">
      <aside
        aria-label="Desk controls"
        className="grid content-start gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px] desk:col-span-4 desk:col-start-9 desk:row-start-1"
      >
        <SectionLabel as="p" n={1} className="mb-0">
          Desk controls
        </SectionLabel>
        <p className="font-mono text-sm text-muted">
          {chains ? `${String(chains.length).padStart(2, '0')} ALERT CHAINS ON THE DESK` : 'LOADING DESK'}
        </p>
        {chains && chains.length > 0 && (
          <table className="w-full border-collapse border-t-[3px] border-ink text-sm [border-top-style:double]">
            <caption className="sr-only">Desk ledger</caption>
            <thead>
              <tr className="label-caps text-left text-muted">
                <th scope="col" className="border-b border-rule py-1.5 font-medium">
                  Chain
                </th>
                <th scope="col" className="border-b border-rule py-1.5 text-right font-medium">
                  Ver.
                </th>
              </tr>
            </thead>
            <tbody>
              {chains.map((c) => (
                <tr key={c.chain_id}>
                  <td className="break-all border-b border-rule py-1.5 font-mono">{c.chain_id}</td>
                  <td className="border-b border-rule py-1.5 text-right font-mono font-medium">v{c.version}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onReset}>
            Reset demo data
          </Button>
        </div>
      </aside>
      {chains && (
        <div className="grid min-w-0 content-start desk:col-span-8 desk:row-start-1">
          <SectionLabel as="p" n={2}>
            Alert chains
          </SectionLabel>
          <ul aria-label="Alert chains" className="grid gap-4">
            {chains.map((c) => (
              <ChainCard key={c.chain_id} chain={c} token={token} onDone={onDone} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
