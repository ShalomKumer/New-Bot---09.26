import type { AdminBotRiskCounts } from '../../../api/adminConsentsClient.js';
import { Fact } from '../../../components/ui/Fact.js';
import { Count } from './ReportBits.js';

/** The bots by the risk disclosure on record: counts only. */
export const BotCounts = ({ counts }: { readonly counts: AdminBotRiskCounts }) => (
  <dl className="flex flex-col gap-3">
    <Fact term="בוטים">{counts.total}</Fact>
    <Fact term="באישור הגרסה בתוקף">
      <Count part={counts.current} total={counts.total} />
    </Fact>
    <Fact term="באישור גרסה אחרת">
      <Count part={counts.older} total={counts.total} />
    </Fact>
    <Fact term="בלי אישור רשום">
      <Count part={counts.none} total={counts.total} />
    </Fact>
  </dl>
);
