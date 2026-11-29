import type { monthlySales } from '../finance';
import { money } from '../format';

export default function SalesChart({ series }: { series: ReturnType<typeof monthlySales> }) {
  const maximum = Math.max(1, ...series.flatMap(entry => [entry.revenue, Math.abs(entry.profit)]));
  const hasLoss = series.some(entry => entry.profit < 0);
  return <div className="chart" aria-label="Receita e lucro por mês em reais">
    <div className="chart-legend"><span>Receita</span><span>Lucro</span>{hasLoss && <span>Prejuízo</span>}</div>
    <ul className="chart-months">
      {series.map(({ month, revenue, profit }) => <li className="chart-month" key={month}>
        <time dateTime={month.split('/').reverse().join('-')}>{month}</time>
        <div className="chart-bars" aria-hidden="true">
          <div className="chart-track"><span className="chart-revenue" style={{ width: `${revenue / maximum * 100}%` }} /></div>
          <div className="chart-track"><span className={profit < 0 ? 'chart-loss' : 'chart-profit'}
            style={{ width: `${Math.abs(profit) / maximum * 100}%` }} /></div>
        </div>
        <div className="chart-values"><span><span className="sr-only">Receita </span>{money(revenue)}</span>
          <span><span className="sr-only">{profit < 0 ? 'Prejuízo ' : 'Lucro '}</span>{money(profit)}</span></div>
      </li>)}
    </ul>
  </div>;
}
