interface CalculatorCount {
  path: string;
  name: string;
  total: number;
  today: number;
}

interface DailyCount {
  date: string;
  count: number;
}

export function calculatorDashboard(rows: CalculatorCount[], days: DailyCount[]): string {
  const format = new Intl.NumberFormat('en-IN');
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const today = rows.reduce((sum, row) => sum + row.today, 0);
  const maximum = Math.max(1, ...days.map(day => day.count));

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Calculator usage | ConverterAllAI</title>
  <style>
    :root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; }
    body { margin: 0; background: Canvas; color: CanvasText; }
    main { max-width: 52rem; margin: auto; padding: 1rem; }
    header { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: .5rem; }
    h1 { font-size: clamp(1.5rem, 5vw, 2.25rem); }
    .cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
    article, section { border: 1px solid GrayText; border-radius: .75rem; padding: .8rem; }
    section { margin-top: 1rem; }
    article p { margin: .25rem 0 0; font-weight: 750; font-size: clamp(1.3rem, 6vw, 2.65rem); overflow-wrap: anywhere; }
    h2 { margin: 0; font-size: 1rem; }
    table { width: 100%; border-collapse: collapse; text-align: left; }
    th, td { padding: .5rem .25rem; }
    tbody tr + tr { border-top: 1px solid GrayText; }
    td:not(:first-child), th:not(:first-child) { text-align: right; }
    .days { margin: .75rem 0 0; padding: 0; list-style: none; }
    .days li { display: grid; grid-template-columns: 6rem minmax(0, 1fr) auto; gap: .5rem; align-items: center; }
    meter { width: 100%; min-width: 0; }
  </style>
</head>
<body>
<main>
  <header><h1>Calculator usage</h1><a href="/admin/calculators">Refresh counts</a></header>
  <div class="cards">
    <article><h2>Total Calculations</h2><p>${format.format(total)}</p></article>
    <article><h2>Today’s Calculations</h2><p>${format.format(today)}</p></article>
  </div>
  <section>
    <h2>Last 7 days</h2>
    <ul class="days">${days.map(day => `<li><time datetime="${day.date}">${day.date}</time><meter aria-label="Calculations on ${day.date}" min="0" max="${maximum}" value="${day.count}"></meter><span>${format.format(day.count)}</span></li>`).join('')}</ul>
  </section>
  <section>
    <h2>Usage by calculator</h2>
    <table>
      <thead><tr><th scope="col">Calculator</th><th scope="col">Total</th><th scope="col">Today</th></tr></thead>
      <tbody>${rows.map(row => `<tr><th scope="row"><a href="${row.path}">${row.name}</a></th><td>${format.format(row.total)}</td><td>${format.format(row.today)}</td></tr>`).join('')}</tbody>
    </table>
  </section>
  <p>Counts include calculations from browsers that allow optional analytics. Days use India Standard Time.</p>
</main>
</body>
</html>`;
}
